import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import App from './App'
import { SpeakerLibraryEditor } from './components/SpeakerLibraryEditor'
import { BUILT_IN_LIBRARY } from './model/library'

describe('app smoke test', () => {
  it('renders the planner with the default project without crashing', () => {
    const html = renderToString(createElement(App))
    expect(html).toContain('Speaker Planner')
    expect(html).toContain('Main L')
    expect(html).toContain('Delay times')
    expect(html.replace(/<!-- -->/g, '')).toContain('Listeners (1)')
    expect(html).toContain('Back of room')
  })

  it('renders the speaker profile editor', () => {
    const html = renderToString(createElement(SpeakerLibraryEditor, { library: BUILT_IN_LIBRARY, onChange: () => {}, usage: {} }))
    expect(html).toContain('EX-12')
    expect(html).toContain('Off-axis response')
  })
})
