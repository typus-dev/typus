/**
 * Which settings are secrets, by the end of the name. The only list: encryption, masking and logs all ask it.
 * There used to be three copies, and each of them missed "secret_key", so such a row was neither hidden nor encrypted.
 */
const SECRET_KEY = /(password|secret|token|credentials?|(api|access|private|secret)[_\-.]?key)$/i;

export const isSecretKey = (key: string): boolean => SECRET_KEY.test(key);
