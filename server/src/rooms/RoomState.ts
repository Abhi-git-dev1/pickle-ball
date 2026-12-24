import { Schema, type } from '@colyseus/schema';

export class PlayerSchema extends Schema {
  @type('string') id: string = '';
  @type('string') name: string = 'PLAYER';
  @type('number') side: number = 0;
  @type('number') x: number = 0;
  @type('number') z: number = 0;
  @type('number') vx: number = 0;
  @type('number') vz: number = 0;
  @type('number') facingX: number = 0;
  @type('number') facingZ: number = -1;
  @type('number') dashTimer: number = 0;
  @type('number') dashCooldown: number = 0;
  @type('number') swingTimer: number = 0;
  @type('number') swingCooldown: number = 0;
  @type('string') lastShotType: string = 'normal';
  @type('number') lastInputSeq: number = 0;
  @type('number') score: number = 0;
  @type('number') colorIndex: number = 0;
  @type('boolean') connected: boolean = true;
  @type('boolean') rematchReady: boolean = false;
  @type('number') winners: number = 0;
  @type('number') smashes: number = 0;
  @type('number') aces: number = 0;
  @type('number') shotsHit: number = 0;
}

export class BallSchema extends Schema {
  @type('number') x: number = 0;
  @type('number') y: number = 1.1;
  @type('number') z: number = 0;
  @type('number') vx: number = 0;
  @type('number') vy: number = 0;
  @type('number') vz: number = 0;
  @type('number') spin: number = 0;
  @type('number') lastHitter: number = -1;
  @type('string') lastShotType: string = 'serve';
  @type('boolean') inPlay: boolean = false;
  @type('number') targetX: number = 0;
  @type('number') targetZ: number = 0;
}

export class PickleballRoomState extends Schema {
  @type('string') roomCode: string = '';
  @type('boolean') isPrivate: boolean = false;
  @type('string') phase: string = 'waiting';
  @type('number') phaseTimer: number = 0;
  @type('number') server: number = 0;
  @type('string') serveSide: string = 'right';
  @type('number') rallyCount: number = 0;
  @type('number') longestRally: number = 0;
  @type('number') winner: number = -1;
  @type('number') lastScorer: number = -1;
  @type('string') lastReason: string = '';
  @type('string') callout: string = 'WAITING FOR OPPONENT';
  @type('number') serverTick: number = 0;
  @type([PlayerSchema]) players = new Array<PlayerSchema>();
  @type(BallSchema) ball = new BallSchema();
}
