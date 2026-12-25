import { createSignal, flush, For, onCleanup, Show } from 'solid-js';
import { fetchLineage, searchTaxa } from './inaturalist.js';
import { setTaxon, taxon } from './settings.js';

// The base taxon: a field that searches iNaturalist's taxa by name as you type, or offers the
//  lineage of a dropped taxon link

const SEARCH_DELAY_MS = 250;

export const taxonLabel = t => t.commonName ? `${ t.commonName } (${ t.name })` : t.name;

/** props.onChoose() is called once a taxon has been chosen from a list */
export const TaxonPicker = props =>
{
  const [ text, setText ] = createSignal( null );
  const [ found, setFound ] = createSignal( [] );
  // A dropped taxon's lineage opens above the field, ending with that taxon next to it
  const [ lineage, setLineage ] = createSignal( false );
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
    setLineage( false );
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
    setLineage( false );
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

  // A taxon and all those above it, in a list above the field, for choosing a higher taxon
  let inputEl;
  let listEl;
  const showLineage = async id =>
  {
    close();
    const thisSearch = searchRun;
    let taxa;
    try {
      taxa = await fetchLineage( id );
    } catch ( err ) {
      console.warn( 'Taxon not found:', err );
      return;
    }
    if ( thisSearch !== searchRun ) return;
    // Focused, so that leaving the field or Escape closes the list
    inputEl .focus();
    setFound( taxa );
    setLineage( true );
    setActive( taxa.length - 1 );
    // Scrolled to the end, where the taxon itself is
    flush();
    listEl.scrollTop = listEl.scrollHeight;
  }

  const keyDown = e =>
  {
    const n = found() .length;
    // With no list showing, the up arrow offers the taxa above the chosen one
    if ( e.key === 'ArrowUp' && ! n ) showLineage( taxon().id );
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

  // A dropped iNaturalist taxon link (a result's tile, or one from another page) offers that
  //  taxon and all those above it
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
    if ( id ) showLineage( id );
  }

  onCleanup( () => clearTimeout( timer ) );

  return (
    <div class="taxon-picker">
      <label for="taxon">Taxon</label>
      <div class="taxon-field">
        <input id="taxon" ref={ inputEl } type="search" autocomplete="off" spellcheck={ false }
          role="combobox" aria-expanded={ found() .length > 0 } aria-controls="taxon-suggestions"
          class={ { dropping: dropping() } } onDragOver={ dragOver } onDragLeave={ () => setDropping( false ) }
          onDrop={ drop } value={ shown() } onFocus={ e => e.currentTarget .select() }
          onInput={ input } onKeyDown={ keyDown } onBlur={ close } />
        {/* Keeps the field focused, so a second click closes the list */}
        <button type="button" class="small higher" title="Choose a higher taxon (↑)"
          aria-label="Choose a higher taxon" onMouseDown={ e => e .preventDefault() }
          onClick={ () => lineage() ? close() : showLineage( taxon().id ) }>▲</button>
        <Show when={ found() .length }>
          {/* mousedown would blur the field and close the list before the click */}
          <ul id="taxon-suggestions" ref={ listEl } class={ [ 'suggestions', { above: lineage() } ] } role="listbox" onMouseDown={ e => e .preventDefault() }>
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
    </div>
  );
}
