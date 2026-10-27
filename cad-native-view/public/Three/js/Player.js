import { UIPanel } from './libs/ui.js';
import { APP } from './libs/app.js';

function Player( editor ) {

	const signals = editor.signals;

	const container = new UIPanel();
	container.setId( 'player' );
	container.setPosition( 'absolute' );
	container.setDisplay( 'none' );

	//

	const player = new APP.Player();
	let playing = false;
	container.dom.appendChild( player.dom );

	const resize = function () {

		player.setSize( container.dom.clientWidth, container.dom.clientHeight );

	};
	window.addEventListener('resize', resize);

	signals.windowResize.add( function () {

		player.setSize( container.dom.clientWidth, container.dom.clientHeight );

	} );

	signals.startPlayer.add( function () {

		container.setDisplay( '' );

		player.load( editor.toJSON() );
		player.setSize( container.dom.clientWidth, container.dom.clientHeight );
		player.play();
		playing = true;

	} );

	signals.stopPlayer.add( function () {

		container.setDisplay( 'none' );

		if (playing) player.stop();
		playing = false;
		player.dispose();

	} );

	container.dispose = function () {
		window.removeEventListener('resize', resize);
		if (playing) player.stop();
		playing = false;
		player.dispose();
	};
	return container;

}

export { Player };
