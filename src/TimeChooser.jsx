import { createMemo, createSignal, For, onCleanup, onSettled, Repeat, Show, untrack } from 'solid-js';
import { MAX_WEEKS, setTime, setWeeks, time, weeks } from './settings.js';
import { reducedMotion } from './motion.js';

// The time chooser: a calendar of week rows (Monday first, like ISO weeks) that scrolls without
//  end behind a fixed window.  The window always holds the chosen week and `weeks` weeks either
//  side, so changing the radius stretches or squeezes the rows, down to ± 1 week and up to a year's
//  rows in view; past those the window itself shrinks or grows.  The chosen week is the one in
//  the middle; dragging, the wheel or the arrow keys scroll, and a click brings that week to the
//  middle.  The wheel over the radius slider changes the radius.  Rows are numbered by weeks since the Monday of 5 Jan 1970.
//  props.observations, if given, is a Map from 'month-day' to a number of observations, which each
//  day shows as a circle centred on its top left corner, its area in proportion.

// The window's share of the calendar's height, which is set by the layout, between the zoom limits
const WINDOW_SHARE = 0.5;
// The zoom limits: rows no taller than for ± 1 week, and no fewer than a year's showing.  Beyond
//  them the window shrinks to the middle week, or grows to fill the calendar.
const MIN_ZOOM_WEEKS = 1;
const MAX_ROWS = 52;
const SNAP_MS = 250;
const WHEEL_SETTLE_MS = 150;
// Wheel scrolling (in pixels) for each week more or less
const WHEEL_STEP_PX = 60;
const DRAG_PX = 4;
const DAY_MS = 86400000;
// Rows shorter than this show no day numbers
const MIN_DAYS_H = 16;
// Between the turn of the year's line and the years beside it
const YEAR_GAP = '16pt';
const MONTHS = [ 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec' ];

// Days since 1 Jan 1970 of a date's local calendar day
const dayNumber = date => Date.UTC( date .getFullYear(), date .getMonth(), date .getDate() ) / DAY_MS;
const weekIndex = date => Math.floor( ( dayNumber( date ) - 4 ) / 7 );
// The UTC date of a day number, for reading its calendar fields
const dayDate = n => new Date( n * DAY_MS );
const mondayOf = week => 4 + 7 * week;

const shiftWeeks = ( date, n ) =>
{
  const d = new Date( date );
  d .setDate( d .getDate() + 7 * n );
  return d;
}

const formatDay = d => `${ MONTHS[ d .getUTCMonth() ] } ${ d .getUTCDate() }, ${ d .getUTCFullYear() }`;

// Months are numbered from Jan 1970, for the labels
const monthOf = d => d .getUTCFullYear() * 12 + d .getUTCMonth() - 1970 * 12;
const monthStart = month => Date.UTC( 1970 + Math .floor( month / 12 ), month % 12, 1 ) / DAY_MS;
// A month's middle, in rows: halfway between the middles of its first and last weeks' rows
const monthMiddle = month =>
{
  const weekOf = day => Math .floor( ( day - 4 ) / 7 );
  return ( weekOf( monthStart( month ) ) + weekOf( monthStart( month + 1 ) - 1 ) ) / 2;
}

const MonthLabel = props =>
{
  const month = untrack( () => props.month );
  return (
    <span class={ [ 'month-label', { year: month % 12 === 0 } ] }
      style={ { transform: `translateY(${ props.top( monthMiddle( month ) ) }px) translateY(-50%)` } }>
      { MONTHS[ month % 12 ] }
    </span>
  );
}

// With no day numbers showing, a turn of the year has the years on either side of its line, a
//  fixed gap above its highest step and below its lowest.  props.month is the January.
const YearLabels = props =>
{
  const month = untrack( () => props.month );
  const jan1 = monthStart( month );
  const week = Math .floor( ( jan1 - 4 ) / 7 );
  // Unless 1 January is a Monday, the line steps down a row partway across
  const lowest = ( jan1 - 4 ) % 7 === 0 ? week : week + 1;
  const year = 1970 + month / 12;
  return (
    <>
      <span class="year-label" style={ { transform: `translateY(${ props.top( week ) }px) translateY(-100%) translateY(-${ YEAR_GAP })` } }>
        { year - 1 }
      </span>
      <span class="year-label" style={ { transform: `translateY(${ props.top( lowest ) }px) translateY(${ YEAR_GAP })` } }>
        { year }
      </span>
    </>
  );
}

const Week = props =>
{
  const days = untrack( () => Array .from( { length: 7 }, ( _, k ) => dayDate( mondayOf( props.week ) + k ) ) );
  const today = untrack( props.today );
  return (
    <div class="week" style={ { transform: `translateY(${ props.top() }px)`, height: `${ props.height() }px` } }>
      <span />
      { days .map( d => (
        <span class={ [ 'day', {
          'odd-month': d .getUTCMonth() % 2 === 1,
          'first': d .getUTCDate() === 1,
          // Edges between December and January: below the last week of December, and left of 1 January
          'year-top': d .getUTCMonth() === 0 && d .getUTCDate() <= 7,
          'year-left': d .getUTCMonth() === 0 && d .getUTCDate() === 1,
          'today': d .getTime() === today * DAY_MS,
        } ] } style={ { '--dot': props.dot( `${ d .getUTCMonth() + 1 }-${ d .getUTCDate() }` ) } }>{ d .getUTCDate() }</span>
      ) ) }
    </div>
  );
}

export const TimeChooser = props =>
{
  let viewEl;
  const today = dayNumber( new Date() );
  const [ center, setCenter ] = createSignal( weekIndex( untrack( time ) ) );
  const [ viewH, setViewH ] = createSignal( 0 );
  const rowH = createMemo( () => {
    const shareH = Math .max( 1, Math .round( viewH() * WINDOW_SHARE ) );
    const fitted = shareH / ( 2 * weeks() + 1 );
    return Math .min( shareH / ( 2 * MIN_ZOOM_WEEKS + 1 ), Math .max( Math .max( 1, viewH() ) / MAX_ROWS, fitted ) );
  } );
  // Rows too short for day numbers
  const compact = () => rowH() < MIN_DAYS_H;
  const windowH = () => Math .min( viewH(), ( 2 * weeks() + 1 ) * rowH() );
  const first = createMemo( () => Math.floor( center() - viewH() / 2 / rowH() ) - 1 );
  const count = createMemo( () => Math.ceil( viewH() / rowH() ) + 3 );
  // The top of a week's row, and its middle (fractional weeks are between rows)
  const rowTop = week => viewH() / 2 + ( week - center() - 0.5 ) * rowH();
  const rowMiddle = week => rowTop( week ) + rowH() / 2;
  // The months with any week showing
  const months = createMemo( () => {
    const from = monthOf( dayDate( mondayOf( first() ) ) );
    const to = monthOf( dayDate( mondayOf( first() + count() ) + 6 ) );
    return Array .from( { length: to - from + 1 }, ( _, k ) => from + k );
  } );
  // The Januaries of the turns of the year near enough to show a year beside them
  const yearTurns = createMemo( () => [ ...new Set( months()
    .filter( m => m % 12 === 0 || m % 12 === 11 ) .map( m => m + ( m % 12 === 11 ? 1 : 0 ) ) ) ] );
  const selected = createMemo( () => dayDate( mondayOf( weekIndex( time() ) ) ) );
  // A day's circle's radius, as a share of the largest, which is for the most observed day
  const most = createMemo( () => props.observations ? Math .max( 0, ...props.observations .values() ) : 0 );
  const dot = monthDay => most() ? Math .sqrt( ( props.observations .get( monthDay ) ?? 0 ) / most() ) : 0;

  // Animated scrolling, cancelled by any new scrolling
  let frame = 0;
  const stopAnimation = () => cancelAnimationFrame( frame );

  // Make `week` the chosen one, scrolling it to the middle
  const settle = week =>
  {
    stopAnimation();
    setTime( t => shiftWeeks( t, week - weekIndex( t ) ) );
    const from = untrack( center );
    if ( reducedMotion() || from === week ) {
      setCenter( week );
      return;
    }
    const start = performance .now();
    const step = now => {
      const f = Math .min( 1, ( now - start ) / SNAP_MS );
      const eased = 1 - ( 1 - f ) ** 3;
      setCenter( from + ( week - from ) * eased );
      if ( f < 1 ) frame = requestAnimationFrame( step );
    };
    frame = requestAnimationFrame( step );
  }

  // The week at a height in the view
  const weekAt = y => Math .floor( center() + ( y - viewH() / 2 ) / rowH() + 0.5 );

  let drag = null;
  const pointerDown = e =>
  {
    if ( e.button !== 0 ) return;
    stopAnimation();
    drag = { id: e.pointerId, y: e.clientY, center: center(), moved: false };
    viewEl .setPointerCapture( e.pointerId );
  }
  const pointerMove = e =>
  {
    if ( drag ?.id !== e.pointerId ) return;
    const dy = e.clientY - drag.y;
    if ( Math .abs( dy ) > DRAG_PX ) drag.moved = true;
    if ( drag.moved ) setCenter( drag.center - dy / rowH() );
  }
  const pointerUp = e =>
  {
    if ( drag ?.id !== e.pointerId ) return;
    const { moved } = drag;
    drag = null;
    if ( moved ) settle( Math .round( center() ) );
    else settle( weekAt( e.clientY - viewEl .getBoundingClientRect().top ) );
  }

  // The wheel's movement in pixels
  const wheelDelta = e => e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * viewH() : e.deltaY;

  // The wheel over the calendar scrolls it, settling on a week once it stops
  let scrollTimer;
  const scrollWheel = e =>
  {
    e .preventDefault();
    stopAnimation();
    setCenter( c => c + wheelDelta( e ) / rowH() );
    clearTimeout( scrollTimer );
    scrollTimer = setTimeout( () => settle( Math .round( untrack( center ) ) ), WHEEL_SETTLE_MS );
  }

  // The wheel over the radius slider zooms, like the map's: up for fewer weeks, down for more
  let wheelPx = 0;
  let wheelTimer;
  const zoomWheel = e =>
  {
    e .preventDefault();
    wheelPx += wheelDelta( e );
    const steps = Math .trunc( wheelPx / WHEEL_STEP_PX );
    if ( steps ) {
      wheelPx -= steps * WHEEL_STEP_PX;
      setWeeks( w => Math .max( 0, Math .min( MAX_WEEKS, w + steps ) ) );
    }
    // A pause starts the next gesture afresh
    clearTimeout( wheelTimer );
    wheelTimer = setTimeout( () => { wheelPx = 0; }, WHEEL_SETTLE_MS );
  }

  const keyDown = e =>
  {
    const by = { ArrowUp: -1, ArrowDown: 1, PageUp: -( 2 * weeks() + 1 ), PageDown: 2 * weeks() + 1 }[ e.key ];
    if ( by ) settle( Math .round( center() ) + by );
    else if ( e.key === 'Home' ) settle( weekIndex( new Date() ) );
    else return;
    e .preventDefault();
  }

  // The wheel listeners can't be passive, since they stop the page scrolling
  let radiusEl;
  const resize = new ResizeObserver( () => setViewH( viewEl.clientHeight ) );
  onSettled( () => {
    viewEl .addEventListener( 'wheel', scrollWheel, { passive: false } );
    radiusEl .addEventListener( 'wheel', zoomWheel, { passive: false } );
    resize .observe( viewEl );
  } );
  onCleanup( () => {
    resize .disconnect();
    stopAnimation();
    clearTimeout( wheelTimer );
    clearTimeout( scrollTimer );
  } );

  const radiusText = () => weeks() >= MAX_WEEKS ? 'all year'
    : `± ${ weeks() } week${ weeks() === 1 ? '' : 's' }`;

  return (
    <section class="chooser time-chooser">
      <header>
        <h2>When</h2>
        <button type="button" class="small" onClick={ () => settle( weekIndex( new Date() ) ) }>This week</button>
      </header>
      <div class="time-body">
        <div class="calendar-column">
          <div class="calendar-head">
            <span />
            { [ 'M', 'T', 'W', 'T', 'F', 'S', 'S' ] .map( d => <span>{ d }</span> ) }
          </div>
          <div class={ [ 'calendar', { compact: compact() } ] } ref={ viewEl } tabindex="0"
            role="slider" aria-label="Week" aria-valuetext={ `Week of ${ formatDay( selected() ) }` }
            style={ { '--row-h': `${ rowH() }px` } }
            onPointerDown={ pointerDown } onPointerMove={ pointerMove }
            onPointerUp={ pointerUp } onPointerCancel={ pointerUp } onKeyDown={ keyDown }>
            <Repeat count={ count() } from={ first() }>
              { week => <Week week={ week } today={ () => today } height={ rowH } dot={ dot }
                top={ () => rowTop( week ) } /> }
            </Repeat>
            <Show when={ compact() }>
              <For each={ yearTurns() }>{ month => <YearLabels month={ month } top={ rowTop } /> }</For>
            </Show>
            <For each={ months() }>{ month => <MonthLabel month={ month } top={ rowMiddle } /> }</For>
            <div class="window" style={ { height: `${ windowH() }px`, top: `${ ( viewH() - windowH() ) / 2 }px` } } />
          </div>
        </div>
        <div class="weeks-radius" ref={ radiusEl }>
          <output for="weeks-radius">{ radiusText() }</output>
          <input id="weeks-radius" type="range" min="0" max={ MAX_WEEKS } step="1" value={ weeks() }
            aria-label="Weeks either side" onInput={ e => setWeeks( Number( e.currentTarget.value ) ) } />
        </div>
      </div>
    </section>
  );
}
