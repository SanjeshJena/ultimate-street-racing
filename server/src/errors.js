/** An error the client is allowed to see. `code` is stable (the UI maps it to a message), `message` is human readable. */
export class GameError extends Error {
  constructor(code, message) { super(message); this.name = 'GameError'; this.code = code; }
}
export const ERR = {
  BAD_REQUEST: ['BAD_REQUEST', 'That request was not valid.'],
  INVALID_CODE: ['INVALID_CODE', 'That is not a valid room code. Codes have 6 letters or digits (never 0, O, 1 or I).'],
  ROOM_NOT_FOUND: ['ROOM_NOT_FOUND', 'No room with that code exists. Check the code and try again.'],
  ROOM_FULL: ['ROOM_FULL', 'This room is full (8 players).'],
  RACE_IN_PROGRESS: ['RACE_IN_PROGRESS', 'This race has already started. Ask the host to start a new one.'],
  NOT_HOST: ['NOT_HOST', 'Only the host can do that.'],
  NOT_IN_ROOM: ['NOT_IN_ROOM', 'You are not in a room.'],
  ALREADY_IN_ROOM: ['ALREADY_IN_ROOM', 'You are already in a room. Leave it first.'],
  NEED_PLAYERS: ['NEED_PLAYERS', 'You need at least 2 players to start a race.'],
  NOT_READY: ['NOT_READY', 'Every player must be ready before the race can start.'],
  BAD_STATE: ['BAD_STATE', 'You cannot do that right now.'],
  RATE_LIMITED: ['RATE_LIMITED', 'Too many requests. Slow down a little.'],
  SERVER_BUSY: ['SERVER_BUSY', 'The server is full right now. Try again in a few minutes.'],
  BAD_SESSION: ['BAD_SESSION', 'Your session has expired. Join the room again.'],
};
export const fail = (key) => new GameError(...ERR[key]);
