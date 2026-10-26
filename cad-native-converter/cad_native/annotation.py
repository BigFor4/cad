"""Bind decoded block contexts to the drawing's named CANNOSCALE.
No scale is inferred from bounds, filenames or the desired screenshot.
"""
def bind(objects):
    def entry(record,name):
        return next((objects.get(e['handle'],{}) for e in record.get('entries',[]) if e['name']==name),{})
    variables=next((entry(o,'AcDbVariableDictionary') for o in objects.values() if o['nativeType']=='DICTIONARY' and any(e['name']=='AcDbVariableDictionary' for e in o.get('entries',[]))),{})
    current=entry(variables,'CANNOSCALE').get('value')
    for record in objects.values():
        if record['nativeType'] not in ('INSERT','MINSERT'):continue
        extension=objects.get(record.get('extensionDictionaryHandle'),{})
        contexts=entry(entry(extension,'AcDbContextDataManager'),'ACDB_ANNOTATIONSCALES')
        valid=[objects.get(e['handle'],{}) for e in contexts.get('entries',[])]
        valid=[c for c in valid if c.get('nativeType')=='ACDB_BLKREFOBJECTCONTEXTDATA_CLASS' and c.get('decodeStatus')=='decoded']
        selected=next((c for c in valid if current and objects.get(c.get('scaleHandle'),{}).get('name')==current),None)
        if not selected:selected=next((c for c in valid if c.get('defaultContext')),None)
        if selected:
            record['annotationContext']={'handle':selected['handle'],'scaleName':objects.get(selected.get('scaleHandle'),{}).get('name'),
                'selection':'CANNOSCALE' if current and objects.get(selected.get('scaleHandle'),{}).get('name')==current else 'native-default',
                'insertion':selected['insertion'],'scale':selected['scale'],'rotation':selected['rotation']}
    return current
