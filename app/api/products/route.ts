import { NextResponse } from "next/server";
const retired=()=>NextResponse.json({error:"Abre el catálogo desde Planes."},{status:410});
export const POST=retired;export const PATCH=retired;export const DELETE=retired;
