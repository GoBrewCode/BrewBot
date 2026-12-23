### Changed

- BrewBot opens without a sign-in. It makes a local profile on this computer and does not contact an
  account server. Features that need an account are hidden: other computers, the phone app, invitations,
  shared agents and skills, sites and the GitHub connection. To use your own account server, set
  `BREWBOT_AUTH_API_URL`. To show the GitHub connection, set `BREWBOT_GITHUB_CLIENT_ID` and
  `BREWBOT_GITHUB_APP_SLUG` for your own GitHub App.

### Fixed

- Select an SLPC role in the New channel window. Before, the list of roles opened behind the window and
  a click had no effect.
- On Linux and Windows, the message cards next to the agent dock show in full. Before, the cards were
  cut off until you moved the dock.
