import { Command } from '../Command.js';
import { Vector3 } from '../../build/three.module.js';

class SetOdaObjectPositionCommand extends Command {

	constructor(editor, object, position) {
		super(editor);
		this.type = 'SetOdaObjectPositionCommand';
		this.name = 'Set Object Position';
		this.updatable = true;
		this.object = object;
		this.oldPosition = object?.position?.clone() || new Vector3();
		this.newPosition = position?.clone() || this.oldPosition.clone();
	}

	apply(position) {
		this.object.position.copy(position);
		this.object.updateMatrixWorld(true);
		this.object.odaMergedRecord?.updateTransform?.();
		this.editor.signals.objectChanged.dispatch(this.object);
	}

	execute() { this.apply(this.newPosition); }

	undo() { this.apply(this.oldPosition); }

	update(command) { this.newPosition.copy(command.newPosition); }

	toJSON() {
		const output = super.toJSON(this);
		output.objectUuid = this.object.uuid;
		output.oldPosition = this.oldPosition.toArray();
		output.newPosition = this.newPosition.toArray();
		return output;
	}

	fromJSON(json) {
		super.fromJSON(json);
		this.object = this.editor.objectByUuid(json.objectUuid);
		this.oldPosition = new Vector3().fromArray(json.oldPosition);
		this.newPosition = new Vector3().fromArray(json.newPosition);
	}

}

export { SetOdaObjectPositionCommand };
