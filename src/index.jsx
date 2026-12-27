/* @refresh reload */
import { render } from '@solidjs/web'

import { App } from './App'
import { CompareApp } from './CompareApp'
import { COMPARE_PATH } from './compareList'

// Two screens: the explorer, and the compare screen (often in a window of its own)
render(() => location.pathname === COMPARE_PATH ? <CompareApp /> : <App />, document.getElementById('root'))
