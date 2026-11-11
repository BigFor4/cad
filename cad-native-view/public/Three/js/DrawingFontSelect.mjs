import { getDrawingFontCss, loadDrawingFonts } from './TextFontFamilies.mjs'
import { tr } from './DrawingI18n.mjs';

let nextId = 0
// Native select retains form binding; its browser popup is replaced because
// native option elements cannot reliably display separate font samples.
export function enhanceDrawingFontSelect (select) {
  const popup = document.createElement('div')
  popup.id = `oda-font-options-${++nextId}`
  popup.className = 'oda-font-options'
  popup.setAttribute('role', 'listbox')
  popup.setAttribute('aria-label', `${select.getAttribute('aria-label')} previews`)
  popup.style.cssText = 'display:none;position:fixed;z-index:20000;overflow:auto;background:#202830;border:1px solid #748695;border-radius:3px;box-shadow:0 4px 16px #0008;color:white;box-sizing:border-box;overscroll-behavior:contain;'
  document.body.appendChild(popup)
  select.setAttribute('aria-controls', popup.id)
  select.setAttribute('aria-expanded', 'false')
  let observer, active = -1, opened = false, pointerHandled = false, search = '', searchedAt = 0
  const rows = []
  function highlight (index) {
    active = Math.max(0, Math.min(rows.length - 1, index))
    rows.forEach((row, i) => { row.style.background = i === active ? '#354b5c' : 'transparent'; row.setAttribute('aria-selected', String(select.value === row.dataset.font)) })
    select.setAttribute('aria-activedescendant', rows[active].id)
  }
  function close () {
    opened = false; popup.style.display = 'none'; observer?.disconnect()
    select.setAttribute('aria-expanded', 'false'); select.removeAttribute('aria-activedescendant')
  }
  function choose (font) {
    select.value = font; close(); select.dispatchEvent(new Event('change', { bubbles: true })); select.focus({ preventScroll: true })
  }
  for (const option of select.options) {
    const row = document.createElement('div')
    row.id = `${popup.id}-${rows.length}`; row.dataset.font = option.value
    row.setAttribute('role', 'option'); row.setAttribute('aria-label', option.textContent)
    row.style.cssText = 'display:flex;align-items:center;gap:12px;min-height:43px;padding:6px 10px;box-sizing:border-box;cursor:pointer;border-bottom:1px solid #34404b;'
    const name = document.createElement('span'); name.textContent = option.textContent
    name.style.cssText = 'flex:1;min-width:0;font:11px Arial,sans-serif;'
    const sample = document.createElement('span'); sample.className = 'oda-font-option-preview'; sample.textContent = 'Aa Việt 123'
    sample.style.cssText = `flex:0 0 145px;white-space:nowrap;font:18px ${getDrawingFontCss(option.value)};text-transform:none;`
    sample.style.visibility = 'hidden'
    row.append(name, sample); popup.appendChild(row); rows.push(row)
    row.addEventListener('mousedown', e => e.preventDefault())
    row.addEventListener('click', () => choose(option.value))
    row.addEventListener('mousemove', () => highlight(rows.indexOf(row)))
  }
  function open () {
    const bounds = select.getBoundingClientRect(), width = Math.min(370, window.innerWidth - 16)
    const below = window.innerHeight - bounds.bottom - 8, above = bounds.top - 8
    const height = Math.min(365, Math.max(below, above))
    popup.style.width = `${width}px`; popup.style.maxHeight = `${height}px`
    popup.style.left = `${Math.max(8, Math.min(bounds.left, window.innerWidth - width - 8))}px`
    popup.style.top = `${below >= Math.min(365, above) ? bounds.bottom + 3 : Math.max(8, bounds.top - height - 3)}px`
    popup.style.display = 'block'; opened = true; select.setAttribute('aria-expanded', 'true')
    highlight(rows.findIndex(row => row.dataset.font === select.value)); rows[active].scrollIntoView({ block: 'nearest' })
    observer?.disconnect()
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        const row = entry.target; row.dataset.loading = 'true'; row.title = tr('runtime.fontLoading','Loading font preview…')
        loadDrawingFonts(row.dataset.font).then(() => { row.dataset.loading = 'false'; row.title = ''; row.querySelector('.oda-font-option-preview').style.visibility = 'visible' }).catch(() => { row.dataset.loading = 'error'; row.title = tr('runtime.fontFailed','Font could not be loaded') })
        observer.unobserve(row)
      }
    }, { root: popup, rootMargin: '50px' })
    rows.forEach(row => observer.observe(row))
  }
  const pointer = e => { if (e.button !== 0) return; pointerHandled = true; e.preventDefault(); select.focus({ preventScroll: true }); if (opened) close(); else open() }
  const click = e => { e.preventDefault(); if (pointerHandled) pointerHandled = false; else if (!opened) open() }
  const key = e => {
    if (opened && e.key.length === 1 && /[a-z0-9]/i.test(e.key)) {
      e.preventDefault(); e.stopPropagation(); search = Date.now() - searchedAt > 700 ? e.key : search + e.key; searchedAt = Date.now()
      const index = rows.findIndex(row => row.dataset.font.toLowerCase().startsWith(search.toLowerCase()))
      if (index >= 0) { highlight(index); rows[active].scrollIntoView({ block: 'nearest' }) }
      return
    }
    if (e.key === 'Tab') { close(); return }
    if (!['ArrowDown','ArrowUp','Home','End','Enter',' ','Escape'].includes(e.key)) return
    e.preventDefault(); e.stopPropagation()
    if (e.key === 'Escape') { close(); return }
    if (!opened) { open(); return }
    if (e.key === 'Enter' || e.key === ' ') { choose(rows[active].dataset.font); return }
    highlight(e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : active + (e.key === 'ArrowUp' ? -1 : 1))
    rows[active].scrollIntoView({ block: 'nearest' })
  }
  const outside = e => { if (e.target !== select && !popup.contains(e.target)) close() }
  const scroll = e => { if (opened && !popup.contains(e.target)) close() }
  select.addEventListener('mousedown', pointer); select.addEventListener('click', click); select.addEventListener('keydown', key)
  document.addEventListener('mousedown', outside, true); window.addEventListener('resize', close); document.addEventListener('scroll', scroll, true)
  return { destroy () { close(); popup.remove(); select.removeEventListener('mousedown', pointer); select.removeEventListener('click', click); select.removeEventListener('keydown', key); document.removeEventListener('mousedown', outside, true); window.removeEventListener('resize', close); document.removeEventListener('scroll', scroll, true); select.removeAttribute('aria-controls'); select.removeAttribute('aria-expanded') } }
}
