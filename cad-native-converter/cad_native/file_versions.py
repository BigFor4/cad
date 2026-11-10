"""Owner-scoped logical files and immutable uploaded versions; metadata only."""
from urllib.parse import parse_qs
from pymongo import ReturnDocument
from contextlib import contextmanager
from .api_errors import ApiError


def fail(status, code, message):
    raise ApiError(status, code, message)


class FileVersions:
    @contextmanager
    def locked_file(self,owner,identifier):
        from .cloud import utc
        from datetime import timedelta
        import uuid
        token=uuid.uuid4().hex
        file=self.db.files.find_one_and_update({'id':identifier,'ownerId':owner,'status':'live',
            '$or':[{'mutationUntil':{'$exists':False}},{'mutationUntil':{'$lt':utc()}}]},
            {'$set':{'mutationToken':token,'mutationUntil':utc()+timedelta(seconds=30)}},return_document=ReturnDocument.AFTER)
        if not file:
            self.logical_file(owner,identifier)
            fail(409,'FILE_BUSY','File is being updated. Retry.')
        try:yield file
        finally:self.db.files.update_one({'id':identifier,'mutationToken':token},{'$unset':{'mutationToken':'','mutationUntil':''}})

    def init_files(self):
        self.db.files.create_index('id', unique=True)
        self.db.files.create_index([('ownerId',1),('createdAt',-1)])
        # Idempotent migration: an existing drawing becomes V1 at its existing URL.
        for source in self.db.drawings.find({'kind':'drawing','status':{'$ne':'deleted'},'fileId':{'$exists':False}}):
            self.db.files.update_one({'id':source['id']},{'$setOnInsert':{
                'id':source['id'],'ownerId':source['ownerId'],'filename':source['filename'],
                'createdAt':source['createdAt'],'activeVersionId':source['id'],'nextVersion':1,'status':'live'}},upsert=True)
            self.db.drawings.update_one({'id':source['id']},{'$set':{'fileId':source['id'],'versionNumber':1}})
        self.db.drawings.create_index([('fileId',1),('versionNumber',1)],unique=True,
            partialFilterExpression={'fileId':{'$exists':True}})
        for source in self.db.drawings.find({'kind':'drawing','status':{'$ne':'deleted'},'uploadedBy':{'$exists':False}}):
            user=self.db.users.find_one({'id':source['ownerId']},{'name':1,'email':1}) or {}
            self.db.drawings.update_one({'id':source['id']},{'$set':{'uploadedBy':user.get('name') or user.get('email','')}})

    def logical_file(self, owner, identifier):
        file=self.db.files.find_one({'id':identifier,'ownerId':owner,'status':{'$ne':'deleted'}})
        if not file:fail(404,'NOT_FOUND','File not found.')
        return file

    def attach_version(self, record, file_id=None):
        if file_id is not None:
            import re
            if not isinstance(file_id,str) or not re.fullmatch('[a-f0-9]{32}',file_id):fail(400,'INVALID_OPTIONS','Invalid fileId.')
            with self.locked_file(record['ownerId'],file_id):
                file=self.db.files.find_one_and_update({'id':file_id,'ownerId':record['ownerId'],'status':'live'},
                    {'$inc':{'nextVersion':1}},return_document=ReturnDocument.AFTER)
                self.insert_version(record,file)
        else:
            file={'id':record['id'],'ownerId':record['ownerId'],'filename':record['filename'],
                'createdAt':record['createdAt'],'activeVersionId':record['id'],'nextVersion':1,'status':'live'}
            self.db.files.insert_one(dict(file))
            self.insert_version(record,file)

    def insert_version(self,record,file):
        record.update(fileId=file['id'],versionNumber=file['nextVersion'])
        user=self.db.users.find_one({'id':record['ownerId']}) or {}
        record['uploadedBy']=user.get('name','')
        self.db.drawings.insert_one(dict(record))

    def version(self, owner, file, identifier=None):
        identifier=file['activeVersionId'] if identifier is None else identifier
        import re
        if not isinstance(identifier,str) or not re.fullmatch(r'(?:[a-f0-9]{32}|[1-9][0-9]{0,8})',identifier):
            fail(400,'INVALID_OPTIONS','Invalid version identifier.')
        match={'fileId':file['id'],'ownerId':owner,'status':{'$ne':'deleted'}}
        if identifier.isdecimal() and len(identifier)<=9:match['versionNumber']=int(identifier)
        else:match['id']=identifier
        record=self.db.drawings.find_one(match)
        if not record:fail(404,'NOT_FOUND','Version not found.')
        return record

    def file_summary(self, file, version=None):
        source=version or self.version(file['ownerId'],file)
        return {**self.public_version(source),'id':file['id'],
            'sourceVersionId':source['id'],'activeVersionId':file['activeVersionId'],
            'versionCount':self.db.drawings.count_documents({'fileId':file['id'],'status':{'$ne':'deleted'}})}

    @staticmethod
    def public_version(source):
        return {k:source[k] for k in ('id','sourceVersionId','fileId','versionNumber','filename','bytes','formatForm',
            'status','createdAt','updatedAt','uploadedBy','currentJobId','sha256','immutable') if k in source}

    def remove_version(self, owner, file, version):
        # Serialize activation/deletion/upload allocation on the logical file.
        from .cloud import utc, stamp
        import uuid
        from datetime import timedelta
        token=uuid.uuid4().hex
        locked=self.db.files.find_one_and_update({'id':file['id'],'ownerId':owner,'status':'live',
            '$or':[{'mutationUntil':{'$exists':False}},{'mutationUntil':{'$lt':utc()}}]},
            {'$set':{'mutationToken':token,'mutationUntil':utc()+timedelta(seconds=30)}},return_document=ReturnDocument.AFTER)
        if not locked:fail(409,'FILE_BUSY','File is being updated. Retry.')
        try:
            version=self.version(owner,locked,version['id'])
            remaining=list(self.db.drawings.find({'fileId':file['id'],'id':{'$ne':version['id']},'status':{'$ne':'deleted'}}).sort('versionNumber',-1))
            if not remaining:self.db.files.update_one({'id':file['id'],'mutationToken':token},{'$set':{'status':'deleted'}})
            elif locked['activeVersionId']==version['id']:
                active=next((v for v in remaining if v['status']=='ready'),remaining[0])
                self.db.files.update_one({'id':file['id'],'mutationToken':token},{'$set':{'activeVersionId':active['id']}})
            self.db.drawings.update_one({'id':version['id'],'ownerId':owner},{'$set':{'status':'deleted','deletedAt':stamp()}})
            self.fail_queued(owner,[version['id']])
        finally:self.db.files.update_one({'id':file['id'],'mutationToken':token},{'$unset':{'mutationToken':'','mutationUntil':''}})

    def file_routes(self, handler, url, user):
        import re
        from .cloud import stamp, utc
        method,path,owner=handler.command,url.path,user['id']
        parts=path.strip('/').split('/')
        query=parse_qs(url.query)
        if method=='GET' and path=='/v1/drawings':
            try:page=max(1,min(100000,int(query.get('page',['1'])[0])));size=int(query.get('pageSize',['10'])[0])
            except ValueError:fail(400,'INVALID_PAGE','Invalid page.')
            if size not in (10,20,50,100):fail(400,'INVALID_PAGE_SIZE','Page size must be 10, 20, 50 or 100.')
            match={'ownerId':owner,'status':'live'}
            search=query.get('q',[''])[0][:200]
            pipeline=[{'$match':match},{'$lookup':{'from':'drawings','localField':'activeVersionId','foreignField':'id','as':'active'}},{'$unwind':'$active'}]
            if search:pipeline.append({'$match':{'$or':[{field:{'$regex':re.escape(search),'$options':'i'}} for field in ('filename','active.filename')]}})
            status=query.get('status',[''])[0]
            pipeline.append({'$match':{'active.status':status or {'$ne':'deleted'}}})
            result=list(self.db.files.aggregate([*pipeline,{'$sort':{'createdAt':-1,'id':-1}},
                {'$facet':{'items':[{'$skip':(page-1)*size},{'$limit':size}],'count':[{'$count':'total'}]}}]))[0]
            handler.json_response(200,{'items':[self.file_summary(f,f['active']) for f in result['items']],
                'total':result['count'][0]['total'] if result['count'] else 0,'page':page,'pageSize':size})
            return True
        if len(parts)<3 or parts[:2]!=['v1','drawings']:return False
        # Upload completion and legacy conversion routes use immutable version IDs.
        action=parts[3] if len(parts)>3 else ''
        if action not in ('versions','rebuild','downloads','workspace') and not (len(parts)==3 and method in ('GET','DELETE')):return False
        file=self.logical_file(owner,parts[2])
        if action=='workspace' and len(parts)==4:
            from .workspace import workspace_route
            workspace_route(self,handler,file,self.version(owner,file,query.get('version',[None])[0]))
            return True
        if len(parts)==3:
            if method=='GET':handler.json_response(200,self.file_summary(file,self.version(owner,file,query.get('version',[None])[0])))
            else:
                with self.locked_file(owner,file['id']):
                    self.db.files.update_one({'id':file['id'],'ownerId':owner},{'$set':{'status':'deleted'}})
                    self.db.drawings.update_many({'fileId':file['id'],'ownerId':owner},{'$set':{'status':'deleted','deletedAt':stamp()}})
                    ids=[v['id'] for v in self.db.drawings.find({'fileId':file['id']},{'id':1})]
                    self.fail_queued(owner,ids)
                handler.json_response(200,{'deleted':True})
            return True
        if action=='versions' and len(parts)==4 and method=='GET':
            values=list(self.db.drawings.find({'fileId':file['id'],'ownerId':owner,'status':{'$ne':'deleted'}}).sort('versionNumber',-1))
            handler.json_response(200,{'activeVersionId':file['activeVersionId'],'items':[self.public_version(row) for row in values]})
            return True
        version=None
        if action=='versions' and len(parts) in (5,6):
            version=self.version(owner,file,parts[4])
            if len(parts)==5 and method=='DELETE':
                self.remove_version(owner,file,version)
                handler.json_response(200,{'deleted':True})
                return True
            if len(parts)==6 and parts[5]=='active' and method=='POST':
                with self.locked_file(owner,file['id']):
                    version=self.version(owner,file,version['id'])
                    if version['status']!='ready':fail(409,'SOURCE_NOT_READY','Version is not ready.')
                    self.db.files.update_one({'id':file['id'],'ownerId':owner,'status':'live'},
                        {'$set':{'activeVersionId':version['id'],'updatedAt':stamp()}})
                handler.json_response(200,{'activeVersionId':version['id']})
                return True
            action=parts[5] if len(parts)==6 else ''
        if method=='POST' and action in ('rebuild','downloads'):
            body=self.body(handler)
            version=version or self.version(owner,file,body.get('version'))
            if action=='rebuild':
                self.db.jobs.update_many({'ownerId':owner,'sourceVersionId':version['id'],'formatTo':{'$ne':'THREEJSVIEW'}},
                    {'$set':{'stale':True}})
                previous=self.db.jobs.find_one({'id':version.get('currentJobId'),'ownerId':owner,'formatTo':'THREEJSVIEW'})
                request=dict(previous.get('request') or self.read_json(previous['requestKey'])) if previous else {'mode':'geometry'}
                request.update(sourceVersionId=version['id'],formatForm=version['formatForm'],formatTo='THREEJSVIEW')
                result=self.submit(owner,request,force=True)
                handler.json_response(202,result)
            else:
                target=body.get('format')
                if not isinstance(target,str):fail(400,'INVALID_OPTIONS','Invalid format.')
                if target==version['formatForm']:
                    if 'sha256' not in version:fail(409,'SOURCE_NOT_READY','Source not ready.')
                    handler.json_response(200,{'url':self.url(version['sourceKey']),'filename':version['filename']})
                else:
                    names={'DWG':'output.dwg','SVG':'output.svg','DXF':'output.dxf','PDF':'output.pdf','THREEJSVIEW':'view.cadview'}
                    if target not in names:fail(422,'UNSUPPORTED_CONVERSION','Format not supported.')
                    job=self.submit(owner,{'sourceVersionId':version['id'],'formatForm':version['formatForm'],'formatTo':target,'mode':'geometry'})
                    handler.json_response(202,{'job':job,'artifact':names[target],
                        'filename':version['filename'].rsplit('.',1)[0]+'.'+('cadview' if target=='THREEJSVIEW' else target.lower())})
            return True
        fail(404,'NOT_FOUND','Route not found.')
