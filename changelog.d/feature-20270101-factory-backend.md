### Added

- The factory view can read one group's summary from the board: agent count, the five column counts,
  tokens and cost used, run time, and the latest activity lines. It also reads created and done counts
  per hour or per day, and a paged list of runs filtered by state and agent. These reads change no
  item. A joined server needs the new `slpc-factory-v1` capability.
