import { createMemo, createSignal, For, onCleanup, onSettled, Repeat, untrack } from 'solid-js';
import { MAX_WEEKS, setTime, setWeeks, time, weeks } from './settings.js';
import { reducedMotion } from './motion.js';

// The time chooser: a calendar of week rows (Monday first, like ISO weeks) that scrolls without
//  end behind a fixed window.  The window always holds the chosen week and `weeks` weeks either
//  side, so changing the radius stretches or squeezes the rows.  The chosen week is the one in
//  the middle; dragging or the arrow keys scroll, a click brings that week to the middle, and
//  the wheel changes the radius.  Rows are numbered by weeks since the Monday of 5 Jan 1970.

// The window's share of the calendar's height, which is set by the layout
const WINDOW_SHARE = 0.5;
const SNAP_MS = 250;
const WHEEL_SETTLE_MS = 150;
// Wheel scrolling (in pixels) for each week more or less
const WHEEL_STEP_PX = 60;
const DRAG_PX = 4;
const DAY_MS = 86400000;
// Rows shorter than this show no day numbers
const MIN_DAYS_H = 16;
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
      { month % 12 === 0 && <span class="year-number">{ 1970 + month / 12 }</span> }
    </span>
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
          'today': d .getTime() === today * DAY_MS,
        } ] }>{ d .getUTCDate() }</span>
      ) ) }
    </div>
  );
}

export const TimeChooser = () =>
{
  let viewEl;
  const today = dayNumber( new Date() );
  const [ center, setCenter ] = createSignal( weekIndex( untrack( time ) ) );
  const [ viewH, setViewH ] = createSignal( 0 );
  const windowH = () => Math .round( viewH() * WINDOW_SHARE );
  const rowH = createMemo( () => Math .max( 1, windowH() ) / ( 2 * weeks() + 1 ) );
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
  const selected = createMemo( () => dayDate( mondayOf( weekIndex( time() ) ) ) );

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

  // The wheel zooms, like the map's: up for fewer weeks, down for more
  let wheelPx = 0;
  let wheelTimer;
  const wheel = e =>
  {
    e .preventDefault();
    wheelPx += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * viewH() : e.deltaY;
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

  // The wheel listener can't be passive, since it stops the page scrolling
  const resize = new ResizeObserver( () => setViewH( viewEl.clientHeight ) );
  onSettled( () => {
    viewEl .addEventListener( 'wheel', wheel, { passive: false } );
    resize .observe( viewEl );
  } );
  onCleanup( () => {
    resize .disconnect();
    stopAnimation();
    clearTimeout( wheelTimer );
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
          <div class={ [ 'calendar', { compact: rowH() < MIN_DAYS_H } ] } ref={ viewEl } tabindex="0"
            role="slider" aria-label="Week" aria-valuetext={ `Week of ${ formatDay( selected() ) }` }
            style={ { '--row-h': `${ rowH() }px` } }
            onPointerDown={ pointerDown } onPointerMove={ pointerMove }
            onPointerUp={ pointerUp } onPointerCancel={ pointerUp } onKeyDown={ keyDown }>
            <Repeat count={ count() } from={ first() }>
              { week => <Week week={ week } today={ () => today } height={ rowH }
                top={ () => rowTop( week ) } /> }
            </Repeat>
            <For each={ months() }>{ month => <MonthLabel month={ month } top={ rowMiddle } /> }</For>
            <div class="window" style={ { height: `${ windowH() }px`, top: `${ ( viewH() - windowH() ) / 2 }px` } } />
          </div>
        </div>
        <div class="weeks-radius">
          <output for="weeks-radius">{ radiusText() }</output>
          <input id="weeks-radius" type="range" min="0" max={ MAX_WEEKS } step="1" value={ weeks() }
            aria-label="Weeks either side" onInput={ e => setWeeks( Number( e.currentTarget.value ) ) } />
        </div>
      </div>
    </section>
  );
}
