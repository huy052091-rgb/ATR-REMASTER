import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { usePromo } from '../store/usePromo'
import { BuyLink } from './ProPack'

describe('Pro Presets pack', () => {
  it('opens the Gumroad page in a new tab', () => {
    const html = renderToStaticMarkup(createElement(BuyLink, { className: '', children: 'Buy' }))
    expect(html).toContain('href="https://contenthuy.gumroad.com/l/suno-mastering-presets"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })
  it('is offered after an export until the listener closes the message', () => {
    const { exported, dismissNotice } = usePromo.getState()
    exported()
    expect(usePromo.getState().noticeOpen).toBe(true)
    dismissNotice()
    exported()
    expect(usePromo.getState().noticeOpen).toBe(false)
  })
})
