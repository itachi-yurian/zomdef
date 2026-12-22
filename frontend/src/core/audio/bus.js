/**
 * Lets any part of the interface make a sound without knowing the audio engine.
 * Until the app connects the engine (and in unit tests) nothing happens.
 */
export const sound = { play() {} };
