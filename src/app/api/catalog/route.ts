import { NextRequest, NextResponse } from "next/server";
import { fetchServiceCatalog } from "@/lib/catalog";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const forceRefresh = searchParams.get("refresh") === "true";

  try {
    const data = await fetchServiceCatalog(forceRefresh);
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load service catalog";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}