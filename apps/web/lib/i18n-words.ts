import { msg } from './msg';

/** Messages from packages/data built around a network's name. createTranslate() matches a finished message to its pattern. */
export const patterns = [
  msg('The {name} authorization expired. Reconnect it.'),
  msg('{name} requires operator configuration.'),
  msg('{name} destination grants are invalid.'),
  msg('{name} requires an image or MP4 video.'),
  msg('{name} requires an image.'),
  msg('{name} requires an MP4 video.'),
  msg('{name} does not support video in this connector.'),
  msg('{name} currently supports text only.'),
  msg('{name} allows up to {limit} characters for this post.'),
  msg('{name} is not configured on this server.'),
];

/** Roles, statuses and credit entries come from the database in capitals; pages show them in lower case through t(). */
export const words = [
  msg('owner'), msg('admin'), msg('editor'), msg('reviewer'), msg('viewer'),
  msg('draft'), msg('in review'), msg('approved'), msg('scheduled'), msg('canceled'), msg('publishing'), msg('published'), msg('failed'), msg('uncertain'),
  msg('queued'), msg('running'), msg('succeeded'), msg('completed'), msg('skipped'), msg('sending'), msg('delivered'),
  msg('grant'), msg('reserve'), msg('capture'), msg('refund'), msg('purchase'),
  msg('Monday'), msg('Tuesday'), msg('Wednesday'), msg('Thursday'), msg('Friday'), msg('Saturday'), msg('Sunday'),
  msg('Public'), msg('Unlisted'), msg('Private'),
];
