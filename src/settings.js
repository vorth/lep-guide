import { createSignal } from 'solid-js';
import { fetchTaxon } from './inaturalist.js';

// The search settings: when, where, how far around each, and which taxon.  Each starts from
//  the URL's query parameters if present, then (for some) what was last used, then a default:
//  - time (t, UTC ISO 8601): the URL, else now
//  - place (lat, lng): the URL, else the device's position, else the last used, else Lincoln, NE
//  - radii (km, wks) and taxon (taxon, an iNaturalist id): the URL, else the last used, else defaults

const STORAGE_KEY = 'lep-guide';
const LINCOLN = { lat: 40.8136, lng: -96.7026 };
const DEFAULT_KM = 1;
const DEFAULT_WEEKS = 1;
export const MAX_WEEKS = 26;
const BUTTERFLIES = { id: 47224, name: 'Papilionoidea', rank: 'superfamily', commonName: 'Butterflies' };

const loadStored = () =>
{
  try {
    return JSON.parse( localStorage .getItem( STORAGE_KEY ) ) ?? {};
  } catch {
    return {};
  }
}

const params = new URLSearchParams( location.search );
const stored = loadStored();

// A URL parameter as a number, if present and valid
const numberParam = ( name, valid ) =>
{
  const text = params .get( name );
  if ( text === null || text .trim() === '' ) return undefined;
  const n = Number( text );
  return valid( n ) ? n : undefined;
}

const validKm = n => n > 0;
const validWeeks = n => Number.isInteger( n ) && n >= 0 && n <= MAX_WEEKS;

const initialTime = () =>
{
  const t = params .get( 't' );
  const date = t ? new Date( t ) : null;
  return date && ! isNaN( date ) ? date : new Date();
}

const urlLat = numberParam( 'lat', n => Math.abs( n ) <= 90 );
const urlLng = numberParam( 'lng', n => Math.abs( n ) <= 180 );
export const placeFromUrl = urlLat !== undefined && urlLng !== undefined;
const initialPlace = placeFromUrl ? { lat: urlLat, lng: urlLng }
  : Number.isFinite( stored.lat ) && Number.isFinite( stored.lng ) ? { lat: stored.lat, lng: stored.lng }
  : LINCOLN;

const urlTaxonId = numberParam( 'taxon', n => Number.isInteger( n ) && n > 0 );
const initialTaxon = urlTaxonId === undefined ? stored.taxon ?? BUTTERFLIES
  : urlTaxonId === stored.taxon ?.id ? stored.taxon
  : urlTaxonId === BUTTERFLIES.id ? BUTTERFLIES
  // The name arrives later
  : { id: urlTaxonId, name: `Taxon ${ urlTaxonId }`, rank: '', commonName: null };

/** Whether the page was opened with any search settings in its URL */
export const hasUrlSettings = [ 't', 'lat', 'lng', 'km', 'wks', 'taxon' ] .some( p => params .has( p ) );

export const [ time, setTime ] = createSignal( initialTime() );
export const [ place, setPlace ] = createSignal( initialPlace );
export const [ km, setKm ] = createSignal(
  numberParam( 'km', validKm ) ?? ( validKm( stored.km ) ? stored.km : DEFAULT_KM ) );
export const [ weeks, setWeeks ] = createSignal(
  numberParam( 'wks', validWeeks ) ?? ( validWeeks( stored.wks ) ? stored.wks : DEFAULT_WEEKS ) );
export const [ taxon, setTaxon ] = createSignal( initialTaxon );

// A place set from outside the place chooser (the device's position), for it to move to
export const [ placeRequest, setPlaceRequest ] = createSignal( null );

if ( urlTaxonId !== undefined && initialTaxon.name === `Taxon ${ urlTaxonId }` ) {
  fetchTaxon( urlTaxonId )
    .then( t => setTaxon( current => current.id === t.id ? t : current ) )
    .catch( e => console.warn( 'Taxon lookup failed:', e ) );
}

let placeChosen = false;
/** The user has moved the map, so the device's position, arriving late, shouldn't move it */
export const markPlaceChosen = () => { placeChosen = true; }

/** Ask for the device's position, unless the URL gave a place */
export const locateDevice = () =>
{
  if ( placeFromUrl || ! navigator.geolocation ) return;
  navigator.geolocation .getCurrentPosition(
    ( { coords } ) => {
      if ( placeChosen ) return;
      const p = { lat: coords.latitude, lng: coords.longitude };
      setPlace( p );
      setPlaceRequest( p );
    },
    e => console.info( 'No device position:', e.message ),
    { timeout: 15000, maximumAge: 10 * 60 * 1000 } );
}

/** Remember the settings for next time (not the time, which starts from now) */
export const saveSettings = ( { place, km, weeks, taxon } ) =>
{
  try {
    localStorage .setItem( STORAGE_KEY, JSON.stringify( { ...place, km, wks: weeks, taxon } ) );
  } catch ( e ) {
    console.warn( 'Settings not saved:', e );
  }
}

/** Put the current settings in the page's URL, so it can be bookmarked or shared */
export const writeUrl = () =>
{
  const { lat, lng } = place();
  const query = new URLSearchParams( {
    t: time() .toISOString(),
    lat: lat .toFixed( 5 ),
    lng: lng .toFixed( 5 ),
    km: String( km() ),
    wks: String( weeks() ),
    taxon: String( taxon().id ),
  } );
  history .replaceState( null, '', `${ location.pathname }?${ query }` );
}
