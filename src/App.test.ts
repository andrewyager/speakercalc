import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import App from './App'
import { ListenView } from './components/ListenView'
import { SpeakerLibraryEditor } from './components/SpeakerLibraryEditor'
import { WorkedSheet } from './components/WorkedSheet'
import { View3D } from './components/View3D'
import { analysePoint, prepareSpeakers } from './acoustics/simulate'
import { defaultProject, speakerStatuses, toSimSpeakers } from './model/project'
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

  it('renders the worked sheet with full working for the default project', () => {
    const project = defaultProject()
    const statuses = speakerStatuses(project, BUILT_IN_LIBRARY)
    const sims = toSimSpeakers(project, statuses)
    const prepared = prepareSpeakers(project.room, sims, project.settings)
    const results = project.listeners.map((l) => analysePoint(prepared, { x: l.x, y: l.y, z: l.z }, project.settings))
    const html = renderToString(createElement(WorkedSheet, {
      project, statuses, simSpeakers: sims, listenerResults: results, grid: null, range: { min: 70, max: 100 },
    })).replace(/<!-- -->/g, '')
    expect(html).toContain('Delay times')
    expect(html).toContain('Direct total = 10 log')
    expect(html).toContain('RT60 (Sabine) = 0.161')
    expect(html).toContain('martin-audio.com')
    expect(html).not.toContain('NaN')
  })

  it('renders the listening demo', () => {
    const project = defaultProject()
    const statuses = speakerStatuses(project, BUILT_IN_LIBRARY)
    const html = renderToString(createElement(ListenView, { project, listenerResults: [], statuses, simSpeakers: toSimSpeakers(project, statuses), onSettings: () => {} }))
      .replace(/<!-- -->/g, '')
    expect(html).toContain('Stand in the room and listen')
    expect(html).toContain('What arrives, and when')
    expect(html).toContain('Questions to discuss')
    expect(html).not.toContain('NaN')
    expect(html).toContain('Precedence lab')
    expect(html).toContain('Main L')
  })

  it('renders the 3D view shell', () => {
    const project = defaultProject()
    const html = renderToString(createElement(View3D, {
      project, statuses: speakerStatuses(project, BUILT_IN_LIBRARY), simSpeakers: [], grid: null, layer: 'total',
      range: { min: 70, max: 100 }, selection: { kind: 'speaker', id: 'main-l' }, focus: null, onSelect: () => {}, onSpeaker: () => {},
    }))
    expect(html).toContain('canvas')
    expect(html).toContain('Level as height')
    expect(html).toContain('Vertical section')
    expect(html).toContain('Aim by clicking')
  })
})
