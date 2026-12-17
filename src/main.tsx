import '@fontsource-variable/plus-jakarta-sans'

const isLandingRoute = () => !window.location.hash.startsWith('#/')
const landing = isLandingRoute()

// The landing page and the learning app each load their own global styles.
window.addEventListener('hashchange', () => {
  if (landing !== isLandingRoute()) window.location.reload()
})

if (landing) {
  void import('./landing/main')
} else {
  void import('./app/main')
}
