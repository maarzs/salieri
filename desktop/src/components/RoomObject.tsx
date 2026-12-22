import { Illustration } from './Illustration';

const cells={lamp:0,plant:1,books:2,radio:3,pillow:4,desk:5};
export type RoomItem=keyof typeof cells;

export function RoomObject({item}:{item:RoomItem}) {
  return <Illustration sheet="room" index={cells[item]}/>;
}
