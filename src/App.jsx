import { createEffect, createMemo, createSignal, onCleanup, onSettled, Show } from 'solid-js';

import './App.css';
import { isoWeek, nearbyTaxa, weeksAround } from './inaturalist.js';
import {
  hasUrlSettings, km, locateDevice, place, saveSettings, taxon, time, weeks, writeUrl,
} from './settings.js';
import { TimeChooser } from './TimeChooser.jsx';
import { PlaceChooser } from './PlaceChooser.jsx';
import { TaxonPicker } from './TaxonPicker.jsx';
import { Results } from './Results.jsx';
import { Compare } from './Compare.jsx';

// Wide enough for the comparison panel beside the rest
const WIDE = '(min-width: 1200px)';

export const App = () =>
{
  const [ result, setResult ] = createSignal( { status: 'idle' } );
  const wideQuery = matchMedia( WIDE );
  const [ wide, setWide ] = createSignal( wideQuery.matches );
  const wideChange = e => setWide( e.matches );
  wideQuery .addEventListener( 'change', wideChange );
  onCleanup( () => wideQuery .removeEventListener( 'change', wideChange ) );
  let searchRun = 0;

  // The search the settings describe, and a key that tells whether it's been done already
  const query = createMemo( () => {
    const t = time();
    const r = weeks();
    const { lat, lng } = place();
    return {
      taxonId: taxon().id,
      // As precise as the search uses
      latitude: Number( lat .toFixed( 4 ) ),
      longitude: Number( lng .toFixed( 4 ) ),
      radiusKm: km(),
      weeks: weeksAround( isoWeek( t .getFullYear(), t .getMonth() + 1, t .getDate() ), r, r ),
    };
  } );
  const queryKey = () => JSON.stringify( query() );
  const [ searchedKey, setSearchedKey ] = createSignal( null );

  const search = async () =>
  {
    const q = query();
    const key = queryKey();
    writeUrl();
    setSearchedKey( key );
    const thisSearch = ++searchRun;
    setResult( { status: 'loading' } );
    try {
      const { total, taxa } = await nearbyTaxa( q );
      if ( thisSearch === searchRun ) setResult( { status: 'done', total, taxa } );
    } catch ( e ) {
      if ( thisSearch !== searchRun ) return;
      setResult( { status: 'error', error: e.message } );
      // So it can be tried again
      setSearchedKey( null );
    }
  }

  createEffect( () => ( { place: place(), km: km(), weeks: weeks(), taxon: taxon() } ), saveSettings );

  onSettled( () => {
    locateDevice();
    // A shared or bookmarked link shows its results straight away
    if ( hasUrlSettings ) search();
  } );

  return (
    <div class="app">
      <main>
        <header class="app-header">
          <h1>Lep Guide</h1>
          <p>What has been seen here at this time of year?</p>
        </header>
        <div class="choosers">
          <TimeChooser />
          <PlaceChooser />
        </div>
        <div class="search-bar">
          <TaxonPicker onChoose={ search } />
          <button type="button" class="search" onClick={ search } disabled={ queryKey() === searchedKey() }>Search</button>
        </div>
        <Results result={ result() } />
      </main>
      <Show when={ wide() }>
        <Compare />
      </Show>
    </div>
  );
}
