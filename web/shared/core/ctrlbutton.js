// A "ctrl button": a button with the same purpose as holding Ctrl. A click latches it on or off; holding Ctrl turns it on for as long as
// it is held (all the ctrl buttons of the page together). onChange(on) is called when it turns on or off.
// enabled(): when it returns false the button cannot be on, by click or by Ctrl (its latch is kept; off() takes it away).
//   const edit = ctrlButton(button, {enabled, onChange});   edit.on()   edit.sync()   edit.off()
export function ctrlButton(btn, {enabled = () => true, onChange = () => {}} = {}) {
  let latched = false, held = false, state = false;
  function sync() {
    const now = enabled() && (latched || held);
    btn.classList.toggle('on', now);
    if (now !== state) { state = now; onChange(now); }
  }
  btn.addEventListener('click', () => { latched = !latched; sync(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Control' && !held) { held = true; sync(); } });
  window.addEventListener('keyup', (e) => { if (e.key === 'Control') { held = false; sync(); } });
  window.addEventListener('blur', () => { held = false; sync(); });
  return {on: () => state, sync, off() { latched = false; sync(); }};
}
