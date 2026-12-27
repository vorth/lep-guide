import { createEffect, createMemo, createSignal, onCleanup, onSettled, Show } from 'solid-js';

import './App.css';
import { isoWeek, nearbyTaxa, weeksAround } from './inaturalist.js';
import {
  km, locateDevice, place, saveSettings, taxon, time, weeks, writeUrl,
} from './settings.js';
import { TimeChooser } from './TimeChooser.jsx';
import { PlaceChooser } from './PlaceChooser.jsx';
import { TaxonPicker } from './TaxonPicker.jsx';
import { Results } from './Results.jsx';
import { boaAvailable } from './boa.js';
import { compareInatTaxon, openCompareWindow } from './compareList.js';

const MESSAGE_MS = 4000;
// How long the settings must stay unchanged (by dragging or zooming) before they're searched
const SETTLE_MS = 200;

export const App = () =>
{
  const [ result, setResult ] = createSignal( { status: 'idle' } );
  const [ message, setMessage ] = createSignal( null );
  let messageTimer;
  onCleanup( () => clearTimeout( messageTimer ) );
  let searchRun = 0;

  // Send a result to the compare screen
  const compare = async t =>
  {
    const text = await compareInatTaxon( t );
    setMessage( text );
    clearTimeout( messageTimer );
    messageTimer = setTimeout( () => setMessage( null ), MESSAGE_MS );
  }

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
  const queryKey = createMemo( () => JSON.stringify( query() ) );
  let searchedKey = null;
  let searchTimer;
  onCleanup( () => clearTimeout( searchTimer ) );

  const search = async () =>
  {
    clearTimeout( searchTimer );
    const q = query();
    const key = queryKey();
    if ( key === searchedKey ) return;
    writeUrl();
    searchedKey = key;
    const thisSearch = ++searchRun;
    setResult( { status: 'loading' } );
    try {
      const { total, taxa } = await nearbyTaxa( q );
      if ( thisSearch === searchRun ) setResult( { status: 'done', total, taxa } );
    } catch ( e ) {
      if ( thisSearch !== searchRun ) return;
      setResult( { status: 'error', error: e.message } );
      // So it can be tried again
      searchedKey = null;
    }
  }

  // Each change of the settings restarts the wait, so a drag or zoom is searched once it stops
  createEffect( queryKey, () => {
    clearTimeout( searchTimer );
    searchTimer = setTimeout( search, SETTLE_MS );
  } );

  createEffect( () => ( { place: place(), km: km(), weeks: weeks(), taxon: taxon() } ), saveSettings );

  onSettled( locateDevice );

  return (
    <div class="app">
      <main>
        <header class="app-header">
          <div class="title-row">
            <h1>Lep Guide</h1>
            <Show when={ boaAvailable() }>
              <button type="button" class="small open-compare" onClick={ openCompareWindow }>Compare specimens ↗</button>
            </Show>
          </div>
          <p>What has been seen here at this time of year?</p>
        </header>
        <div class="choosers">
          <TimeChooser />
          <PlaceChooser />
        </div>
        <div class="search-bar">
          <TaxonPicker onChoose={ search } />
        </div>
        <Results result={ result() } onCompare={ boaAvailable() ? compare : null } />
      </main>
      <Show when={ message() }>
        <p class="toast" role="status">{ message() }</p>
      </Show>
    </div>
  );
}
