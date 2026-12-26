/**
 * Stamps the stored theme and language onto the document as soon as the client takes over.
 * The server cannot know either, so it renders the defaults and this corrects them.
 */
export default defineNuxtPlugin(() => {
  usePreferences().restore()
})
