import { NextResponse } from "next/server";
const retired=()=>NextResponse.json({error:"Esta función ya no forma parte de YucaApp."},{status:410});
export const GET=retired;export const POST=retired;export const PATCH=retired;export const DELETE=retired;
