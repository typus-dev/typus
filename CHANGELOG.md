# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.1.123] - 2026-12-30

A security release. Every install of 1.1.122 or older that is reachable from the internet should
be updated.

### Security

- Your own profile accepts only profile fields. Before, a signed-in user could send any column of
  their account, including the administrator flag.
- A password reset code or a refresh token works only for the account it was issued to.
- Guesses are counted per account: ten failed sign-ins in fifteen minutes and the account waits.
- Sign-in, password reset and code checks no longer tell whether an address has an account.
- Passwords and codes are not written to the log.
- A route that does not say who may call it is closed, and records about the server itself are
  readable by administrators only.
- System settings never answer with a stored secret.
- The local install listens on `127.0.0.1` only, and its administrator gets a random password,
  printed once in the log of the first start. Before, it was the same in every copy.
- All libraries with known critical or high vulnerabilities are updated or removed.

### Changed

- `docker-compose.prod.yml` and `docker-compose.dev.yml` count two proxies in front of the backend
  (`TRUST_PROXY=2`): your reverse proxy and the nginx inside the container. If you run a different
  number, set `TRUST_PROXY`, otherwise limits per visitor count the wrong address.
- Baseline settings are written once, on the first start, and no longer replace what an
  administrator changed.

### Removed

- Unused libraries, among them passport, express-session, mysql2, lodash and extract-zip. A plugin
  that imported one of them without declaring it has to declare it now.
