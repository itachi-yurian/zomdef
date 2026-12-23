/**
 * Lets any part of the interface make a sound without knowing the audio engine.
 * Until the app connects the engine (and in unit tests) nothing happens.
 *   play(name, o)    a sound; what it returns can be handed to stop()
 *   dance(tune, at)  the music of a dance you are being shown (see AudioEngine.demo)
 */
export const sound = { play() {}, stop() {}, dance() {} };
