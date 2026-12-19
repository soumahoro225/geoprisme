import type { ImgHTMLAttributes } from "react";
type Props=ImgHTMLAttributes<HTMLImageElement>&{priority?:boolean;fill?:boolean;quality?:number};
export default function Image({priority:_p,fill:_f,quality:_q,...rest}:Props){return <img {...rest}/>}
