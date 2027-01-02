import type {Pose} from '../../src/components/rigMotion';
import type {Outfit, Activity} from '../../src/utils/pet';
import type {JobProp} from '../../src/components/pocketArt';
export function acquire(male:boolean,wake:()=>void):{
  paint(ctx:CanvasRenderingContext2D,frame:{
    pose:Pose;time:number;age:number;held:boolean;still:boolean;tilt:number;
    show?:string;showAge?:number;level?:number;
    expression?:{smile:number;blush:number};
    angle?:number;job?:JobProp;outfit?:Outfit;activity?:Activity;special?:string;
    gait?:'walk'|'perch';stride:number;passing:number;direction:number;
    desk?:{image:HTMLImageElement;pen:{x:number;y:number}};
  }):boolean;
  release():void;
};
