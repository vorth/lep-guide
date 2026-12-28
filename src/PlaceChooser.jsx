import { createEffect, createSignal, onSettled, Show, untrack } from 'solid-js';
import { km, markPlaceChosen, place, placeRequest, setKm, setPlace } from './settings.js';

// The place chooser: a map that moves under a fixed circle.  The map itself is in placeMap.js,
//  loaded once this has been laid out.  props.observations, if given, is a tile URL template for
//  dots to draw over the map.

// Three significant figures are plenty for a radius
const roundKm = km => Number( km .toPrecision( 3 ) );

const formatKm = km => km < 10 ? `${ km .toPrecision( 2 ) } km` : `${ Math .round( km ) .toLocaleString() } km`;
const formatPlace = ( { lat, lng } ) =>
  `${ Math .abs( lat ) .toFixed( 4 ) }° ${ lat < 0 ? 'S' : 'N' }, ${ Math .abs( lng ) .toFixed( 4 ) }° ${ lng < 0 ? 'W' : 'E' }`;

export const PlaceChooser = props =>
{
  let mapEl;
  // What the map shows while it moves; the settings change only when it stops
  const [ live, setLive ] = createSignal( { ...untrack( place ), km: untrack( km ) } );
  const [ map, setMap ] = createSignal( null );
  const [ failed, setFailed ] = createSignal( false );

  onSettled( () => {
    import( './placeMap.js' )
      .then( ( { createPlaceMap } ) => {
        setMap( createPlaceMap( mapEl, { ...place(), km: km() }, {
          change: ( { lat, lng, km }, settled ) => {
            setLive( { lat, lng, km } );
            if ( ! settled ) return;
            setPlace( { lat, lng } );
            setKm( roundKm( km ) );
          },
          user: markPlaceChosen,
        } ) );
      } )
      .catch( e => {
        console.warn( 'Map not loaded:', e );
        setFailed( true );
      } );
  } );

  // The device's position, if it arrives after the map has been made
  createEffect( () => [ map(), placeRequest() ], ( [ m, p ] ) => { if ( m && p ) m .moveTo( p ); } );

  createEffect( () => [ map(), props.observations ], ( [ m, url ] ) => { if ( m ) m .showObservations( url ?? null ); } );

  return (
    <section class="chooser place-chooser">
      <header>
        <h2>Where</h2>
        <span class="summary">{ formatPlace( live() ) }</span>
        <span class="place-radius">Within { formatKm( live().km ) }</span>
      </header>
      <div class="map-wrap">
        <div class="map" ref={ mapEl } />
        <div class="circle" />
        <div class="crosshair" />
        <Show when={ failed() }>
          <p class="map-status">Couldn't load the map.</p>
        </Show>
      </div>
    </section>
  );
}
