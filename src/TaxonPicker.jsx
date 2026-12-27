import { createSignal, flush, For, onCleanup, Show } from 'solid-js';
import { searchTaxa } from './inaturalist.js';
import { setTaxon, taxon } from './settings.js';
import { TaxonBrowser } from './TaxonBrowser.jsx';

// The base taxon: a field that searches iNaturalist's taxa by name as you type, and a button
//  that browses the taxonomy from the chosen taxon, or from a dropped taxon link

const SEARCH_DELAY_MS = 250;

export const taxonLabel = t => t.commonName ? `${ t.commonName } (${ t.name })` : t.name;

/** props.onChoose() is called once a taxon has been chosen from a list */
export const TaxonPicker = props =>
{
  const [ text, setText ] = createSignal( null );
  const [ found, setFound ] = createSignal( [] );
  // The id the taxon browser starts from, while it's open
  const [ browsing, setBrowsing ] = createSignal( null );
  const [ active, setActive ] = createSignal( -1 );
  let timer;
  let searchRun = 0;

  // The field shows the chosen taxon except while something is being typed
  const shown = () => text() ?? taxonLabel( taxon() );

  const close = () =>
  {
    searchRun++;
    clearTimeout( timer );
    setText( null );
    setFound( [] );
    setActive( -1 );
  }

  const choose = t =>
  {
    setTaxon( t );
    close();
    // Applied now, since the search reads it straight away
    flush();
    props.onChoose ?.();
  }

  const input = e =>
  {
    const typed = e.currentTarget.value;
    setText( typed );
    clearTimeout( timer );
    const thisSearch = ++searchRun;
    if ( typed .trim() .length < 2 ) {
      setFound( [] );
      return;
    }
    timer = setTimeout( async () => {
      let results;
      try {
        results = await searchTaxa( typed .trim() );
      } catch {
        results = [];
      }
      if ( thisSearch !== searchRun ) return;
      setFound( results );
      setActive( -1 );
    }, SEARCH_DELAY_MS );
  }

  const keyDown = e =>
  {
    const n = found() .length;
    // With no list showing, the up arrow browses from the chosen taxon
    if ( e.key === 'ArrowUp' && ! n ) setBrowsing( taxon().id );
    else if ( e.key === 'ArrowDown' && n ) setActive( a => ( a + 1 ) % n );
    else if ( e.key === 'ArrowUp' && n ) setActive( a => ( a <= 0 ? n : a ) - 1 );
    else if ( e.key === 'Enter' && found()[ Math .max( 0, active() ) ] ) choose( found()[ Math .max( 0, active() ) ] );
    else if ( e.key === 'Escape' ) {
      close();
      e.currentTarget .blur();
    }
    else return;
    e .preventDefault();
  }

  // A dropped iNaturalist taxon link (a result's tile, or one from another page) browses from
  //  that taxon
  const [ dropping, setDropping ] = createSignal( false );
  const droppedId = dt =>
  {
    const text = dt .getData( 'text/uri-list' ) || dt .getData( 'text/plain' );
    const match = text .match( /inaturalist\.org\/taxa\/(\d+)/ );
    return match && Number( match[ 1 ] );
  }
  const dragOver = e =>
  {
    e .preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDropping( true );
  }
  const drop = async e =>
  {
    e .preventDefault();
    setDropping( false );
    const id = droppedId( e.dataTransfer );
    if ( id ) setBrowsing( id );
  }

  onCleanup( () => clearTimeout( timer ) );

  return (
    <div class="taxon-picker">
      <label for="taxon">Base taxon</label>
      <div class="taxon-field">
        <input id="taxon" type="search" autocomplete="off" spellcheck={ false }
          role="combobox" aria-expanded={ found() .length > 0 } aria-controls="taxon-suggestions"
          class={ { dropping: dropping() } } onDragOver={ dragOver } onDragLeave={ () => setDropping( false ) }
          onDrop={ drop } value={ shown() } onFocus={ e => e.currentTarget .select() }
          onInput={ input } onKeyDown={ keyDown } onBlur={ close } />
        <button type="button" class="small browse" title="Browse the taxonomy (↑)"
          onClick={ () => setBrowsing( taxon().id ) }>Browse Taxonomy…</button>
        <Show when={ found() .length }>
          {/* mousedown would blur the field and close the list before the click */}
          <ul id="taxon-suggestions" class="suggestions" role="listbox" onMouseDown={ e => e .preventDefault() }>
            <For each={ found() }>
              { ( t, i ) => (
                <li role="option" aria-selected={ i() === active() } class={ { active: i() === active() } }
                  onClick={ () => choose( t ) }>
                  <span>{ t.commonName ?? t.name }</span>
                  <span class="sub">{ t.rank } <i>{ t.name }</i></span>
                </li>
              ) }
            </For>
          </ul>
        </Show>
      </div>
      <Show when={ browsing() }>
        <TaxonBrowser start={ browsing() } onChoose={ choose } onClose={ () => setBrowsing( null ) } />
      </Show>
    </div>
  );
}
