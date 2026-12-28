import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { reducedMotion } from './motion.js';

// The place chooser's map (MapLibre GL with OpenFreeMap's OpenStreetMap tiles).  The chosen
//  place is always the map's centre, under a fixed circle whose radius is a quarter of the
//  map's width, so zooming sets the search radius.  Dragging moves the map under the circle,
//  zooming keeps the centre still, and a click pans to the clicked point.  Loaded only when
//  first needed (MapLibre is large).  Adapted from lepido's locationChooser.js.

const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const EARTH_CIRCUMFERENCE_M = 40075016.686;
// MapLibre's world is this many pixels wide at zoom 0
const WORLD_PX = 512;
const MAX_ZOOM = 19;
const PAN_MS = 400;
const OBSERVATIONS = 'observations';
const INAT_ATTRIBUTION = '<a href="https://www.inaturalist.org" target="_blank" rel="noopener">iNaturalist</a>';

const metresPerPixel = ( latitude, zoom ) =>
  ( EARTH_CIRCUMFERENCE_M * Math.cos( ( latitude * Math.PI ) / 180 ) ) / ( WORLD_PX * 2 ** zoom );

/**
 * Show the map in `mapEl`, centred on `start` ({ lat, lng, km }).  The host has
 * change( { lat, lng, km }, settled ), called as the map moves (settled when it stops), and
 * user(), called when the user starts moving the map.  Returns moveTo( { lat, lng } ) and
 * showObservations( tilesUrl ), which draws a raster tile layer over the map (null for none).
 */
export const createPlaceMap = ( mapEl, start, host ) =>
{
  const radiusPx = () => mapEl.clientWidth / 4;
  const zoomFor = ( km, latitude ) =>
    Math.max( 0, Math.min( MAX_ZOOM, Math.log2( ( radiusPx() * metresPerPixel( latitude, 0 ) ) / ( km * 1000 ) ) ) );

  // No tilting or turning: the radius assumes the map is seen from straight above
  const map = new maplibregl.Map( {
    container: mapEl,
    style: STYLE_URL,
    center: [ start.lng, start.lat ],
    zoom: zoomFor( start.km, start.lat ),
    maxZoom: MAX_ZOOM,
    maxPitch: 0,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    doubleClickZoom: false,
    attributionControl: { compact: true },
  } );
  map.scrollZoom .enable( { around: 'center' } );
  map.touchZoomRotate .enable( { around: 'center' } );
  map.touchZoomRotate .disableRotation();
  map.keyboard .disableRotation();
  map .addControl( new maplibregl.NavigationControl( { showCompass: false } ) );

  map .on( 'error', e => console.warn( 'Map error:', e.error ) );

  const report = settled =>
  {
    const { lat, lng } = map .getCenter() .wrap();
    const km = radiusPx() * metresPerPixel( lat, map .getZoom() ) / 1000;
    host.change( { lat, lng, km }, settled );
  }
  map .on( 'move', () => report( false ) );
  map .on( 'moveend', () => report( true ) );
  // Only the user's moves have an originalEvent
  map .on( 'movestart', e => { if ( e.originalEvent ) host.user(); } );
  map .on( 'click', e => {
    host.user();
    map .easeTo( { center: e.lngLat, duration: reducedMotion() ? 0 : PAN_MS } );
  } );

  // Keep the radius when the map changes size, rather than the zoom
  let lastWidth = mapEl.clientWidth;
  new ResizeObserver( () => {
    const width = mapEl.clientWidth;
    if ( width === lastWidth || ! width ) return;
    const zoom = map .getZoom() + Math.log2( width / lastWidth );
    lastWidth = width;
    map .resize();
    map .jumpTo( { zoom } );
  } ) .observe( mapEl );

  const moveTo = ( { lat, lng } ) =>
    map .easeTo( { center: [ lng, lat ], duration: reducedMotion() ? 0 : PAN_MS } );

  // Layers can be added only once the style has loaded
  let loaded = false;
  let observations = null;
  const drawObservations = () =>
  {
    if ( map .getLayer( OBSERVATIONS ) ) map .removeLayer( OBSERVATIONS );
    if ( map .getSource( OBSERVATIONS ) ) map .removeSource( OBSERVATIONS );
    if ( ! observations ) return;
    map .addSource( OBSERVATIONS, { type: 'raster', tiles: [ observations ], tileSize: 256, attribution: INAT_ATTRIBUTION } );
    map .addLayer( { id: OBSERVATIONS, type: 'raster', source: OBSERVATIONS } );
  }
  map .on( 'load', () => {
    loaded = true;
    drawObservations();
  } );
  const showObservations = tilesUrl =>
  {
    if ( tilesUrl === observations ) return;
    observations = tilesUrl;
    if ( loaded ) drawObservations();
  }

  return { moveTo, showObservations };
}
