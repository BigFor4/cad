// Bundled fonts make layout independent of the operating system. Arial,
// Times and Courier use their metric-compatible Liberation equivalents.
const FONT_FILES = {
	Arial: 'LiberationSans',
	'Times New Roman': 'LiberationSerif',
	'Courier New': 'LiberationMono',
	'Liberation Sans': 'LiberationSans',
	'Liberation Serif': 'LiberationSerif',
	'Liberation Mono': 'LiberationMono',
	'Noto Sans': 'NotoSans',
	'Noto Serif': 'NotoSerif',
	'DejaVu Sans Mono': 'DejaVuSansMono',
	Ubuntu: 'Ubuntu',
	'Ubuntu Mono': 'UbuntuMono',
	'Roboto': 'Roboto',
	'Open Sans': 'OpenSans',
	'Lato': 'Lato',
	'Montserrat': 'Montserrat',
	'Lora': 'Lora',
	'Be Vietnam Pro': 'BeVietnamPro',
	'Mulish': 'Mulish',
	'Exo 2': 'Exo2',
	'Nunito': 'Nunito',
	'Work Sans': 'WorkSans',
	'Fira Sans': 'FiraSans',
	'Source Sans 3': 'SourceSans3',
	'Source Serif 4': 'SourceSerif4',
	'IBM Plex Sans': 'IBMPlexSans',
	'IBM Plex Serif': 'IBMPlexSerif',
	'IBM Plex Mono': 'IBMPlexMono',
	'Fira Sans Condensed': 'FiraSansCondensed',
	'Fira Sans Extra Condensed': 'FiraSansExtraCondensed',
	'JetBrains Mono': 'JetBrainsMono',
	'Space Mono': 'SpaceMono',
	'Arimo': 'Arimo',
	'Cousine': 'Cousine',
	'Asap': 'Asap',
	'Carlito': 'Carlito',
	'Josefin Sans': 'JosefinSans',
	'Barlow': 'Barlow',
	'Barlow Condensed': 'BarlowCondensed',
	'Crimson Text': 'CrimsonText',
	'Alegreya': 'Alegreya',
	'Alegreya Sans': 'AlegreyaSans',
	'Bai Jamjuree': 'BaiJamjuree',
	'Sarabun': 'Sarabun',
	'Bitter': 'Bitter',
	'Cabin': 'Cabin',
	'Dancing Script': 'DancingScript',
	'Pacifico': 'Pacifico',
	'Great Vibes': 'GreatVibes',
	'Patrick Hand': 'PatrickHand',
	'Lobster': 'Lobster'
};
const FONT_VARIANTS = {
  "DancingScript": {
    "Regular": "Regular",
    "Bold": "Bold",
    "Italic": "Regular",
    "BoldItalic": "Bold"
  },
  "Pacifico": {
    "Regular": "Regular",
    "Bold": "Regular",
    "Italic": "Regular",
    "BoldItalic": "Regular"
  },
  "GreatVibes": {
    "Regular": "Regular",
    "Bold": "Regular",
    "Italic": "Regular",
    "BoldItalic": "Regular"
  },
  "PatrickHand": {
    "Regular": "Regular",
    "Bold": "Regular",
    "Italic": "Regular",
    "BoldItalic": "Regular"
  },
  "Lobster": {
    "Regular": "Regular",
    "Bold": "Regular",
    "Italic": "Regular",
    "BoldItalic": "Regular"
  }
};
export const SCRIPT_FONT_FAMILIES = [ 'Dancing Script', 'Pacifico', 'Great Vibes', 'Patrick Hand', 'Lobster' ];
const primaryFamilies = [ 'Arial', 'Times New Roman', 'Courier New', ...SCRIPT_FONT_FAMILIES ];
export const TEXT_FONT_FAMILIES = [ ...primaryFamilies, ...Object.keys( FONT_FILES ).filter( family => ! primaryFamilies.includes( family ) ) ];
export function supportsDrawingFontStyle( family, style ) {
  if ( ! SCRIPT_FONT_FAMILIES.includes( family ) ) return true;
  return style === 'bold' && family === 'Dancing Script';
}
export function getDrawingFontUrl( family, weight = 'normal', style = 'normal' ) {
	const variant = weight === 'bold' ? style === 'italic' ? 'BoldItalic' : 'Bold' : style === 'italic' ? 'Italic' : 'Regular';
	const stem = FONT_FILES[ family ] || FONT_FILES.Arial;
	return `/cad-fonts/${ stem }-${ FONT_VARIANTS[ stem ]?.[ variant ] || variant }.ttf`;
}
export function getDrawingFontCss( family ) {
	const resolved = TEXT_FONT_FAMILIES.includes( family ) ? family : 'Arial';
	return `"ODA ${ FONT_FILES[ resolved ] }"`;
}
const loadedFamilies = new Map();
export function loadDrawingFonts( family = 'Arial' ) {
	const stem = FONT_FILES[ family ] || FONT_FILES.Arial;
	if ( loadedFamilies.has( stem ) ) return loadedFamilies.get( stem );
	const loading = Promise.all(
		[ [ 'normal', 'normal', 'Regular' ], [ 'bold', 'normal', 'Bold' ], [ 'normal', 'italic', 'Italic' ], [ 'bold', 'italic', 'BoldItalic' ] ].map( async ( [ weight, style ] ) => {
			const face = new FontFace( `ODA ${ stem }`, `url(${ getDrawingFontUrl( family, weight, style ) })`, { weight, style } );
			await face.load(); document.fonts.add( face );
		} )
	).catch( error => { loadedFamilies.delete( stem ); throw error; } );
	loadedFamilies.set( stem, loading );
	return loading;
}
export function getDxfTextStyle( family ) {
	const name = String( family || 'Arial' );
	const styleName = `ODA_${ name.toUpperCase().replace( /[^A-Z0-9]+/g, '_' ).replace( /^_|_$/g, '' ) }`;
	const font = { Arial: 'arial.ttf', 'Times New Roman': 'times.ttf', 'Courier New': 'cour.ttf' }[ name ] || `${ FONT_FILES[ name ] || name.replace( /[^A-Za-z0-9_-]/g, '' ) }-Regular.ttf`;
	return { name: styleName, font };
}

// DWG/SVG can name the same face by its family, TTF basename or compact
// internal family name. Resolve all three before considering a fallback.
export function resolveDrawingFontStyle(value) {
 const file=String(value || '').split(/[\\/]/).pop().replace(/^['"]|['"]$/g,'').trim()
 const aliases={ 'arial.ttf':['Arial','normal','normal'],'arialbd.ttf':['Arial','bold','normal'],'ariali.ttf':['Arial','normal','italic'],'arialbi.ttf':['Arial','bold','italic'],'times.ttf':['Times New Roman','normal','normal'],'cour.ttf':['Courier New','normal','normal'] }
 Object.assign(aliases,{
  'timesbd.ttf':['Times New Roman','bold','normal'],'timesi.ttf':['Times New Roman','normal','italic'],'timesbi.ttf':['Times New Roman','bold','italic'],
  'courbd.ttf':['Courier New','bold','normal'],'couri.ttf':['Courier New','normal','italic'],'courbi.ttf':['Courier New','bold','italic'],
  'arialn.ttf':['Noto Sans','normal','normal'],'arialnb.ttf':['Noto Sans','bold','normal'],'arialni.ttf':['Noto Sans','normal','italic'],'arialnbi.ttf':['Noto Sans','bold','italic'],
  'tahoma.ttf':['Noto Sans','normal','normal'],'tahomabd.ttf':['Noto Sans','bold','normal'],
  'segoeui.ttf':['Noto Sans','normal','normal'],'segoeuib.ttf':['Noto Sans','bold','normal'],'segoeuii.ttf':['Noto Sans','normal','italic'],'segoeuiz.ttf':['Noto Sans','bold','italic'],
  'cambria.ttf':['Times New Roman','normal','normal'],'cambriab.ttf':['Times New Roman','bold','normal'],'cambriai.ttf':['Times New Roman','normal','italic'],'cambriaz.ttf':['Times New Roman','bold','italic']
 });
 const named={'arial narrow':'arialn.ttf','arial narrow bold':'arialnb.ttf','tahoma':'tahoma.ttf','tahoma bold':'tahomabd.ttf','cambria':'cambria.ttf','cambria bold':'cambriab.ttf','segoe ui':'segoeui.ttf'};
 const alias=named[file.toLowerCase()];if(alias){const [fontFamily,fontWeight,fontStyle]=aliases[alias];return {fontFamily,fontWeight,fontStyle};}
 if(aliases[file.toLowerCase()]){const [fontFamily,fontWeight,fontStyle]=aliases[file.toLowerCase()];return {fontFamily,fontWeight,fontStyle}}
 const plain=file.replace(/\.(ttf|otf)$/i,''),compact=text=>text.toLowerCase().replace(/[^a-z0-9]/g,'')
 const exact=TEXT_FONT_FAMILIES.find(family=>family.toLowerCase()===plain.toLowerCase())
 if(exact)return {fontFamily:exact,fontWeight:'normal',fontStyle:'normal'}
 const variant=plain.match(/(?:[-_ ]?)(BoldItalic|BoldOblique|Regular|Normal|Italic|Oblique|Bold)$/i),stem=variant?plain.slice(0,variant.index):plain
 const fontFamily=TEXT_FONT_FAMILIES.find(family=>compact(family)===compact(stem)||compact(FONT_FILES[family])===compact(stem))
 if(!fontFamily)return null
 return {fontFamily,fontWeight:/bold/i.test(variant?.[1] || '')?'bold':'normal',fontStyle:/italic|oblique/i.test(variant?.[1] || '')?'italic':'normal'}
}

export function resolveDrawingFontFamily(value) {
 return resolveDrawingFontStyle(value)?.fontFamily || 'Arial';
}
