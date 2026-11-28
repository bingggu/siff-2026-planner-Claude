// 공용 도우미: JSON 응답, 짧은 메모리 캐시

export function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

// Worker 인스턴스(isolate)가 살아 있는 동안만 유지되는 캐시.
// 같은 데이터를 짧은 시간에 반복 요청할 때 CGV·SIFF에 다시 묻지 않게 해 준다.
// Worker 메모리(128MB)를 넘지 않도록 전체 크기를 대략 20MB로 묶어 둔다.
const MEM = new Map();
const MEM_LIMIT_BYTES = 20 * 1024 * 1024;
let memBytes = 0;

function sizeOf(value) {
  try {
    return typeof value === 'string' ? value.length * 2 : JSON.stringify(value).length * 2;
  } catch {
    return 1024;
  }
}

function drop(key) {
  const hit = MEM.get(key);
  if (!hit) return;
  memBytes -= hit.size;
  MEM.delete(key);
}

export function memGet(key) {
  const hit = MEM.get(key);
  if (!hit) return null;
  if (hit.exp < Date.now()) {
    drop(key);
    return null;
  }
  return hit.value;
}

export function memSet(key, value, ttlSec) {
  if (ttlSec <= 0) return;
  const size = sizeOf(value);
  if (size > MEM_LIMIT_BYTES / 4) return; // 너무 큰 건 저장하지 않는다
  drop(key);
  while (memBytes + size > MEM_LIMIT_BYTES && MEM.size) drop(MEM.keys().next().value); // 오래된 것부터
  MEM.set(key, { value, exp: Date.now() + ttlSec * 1000, size });
  memBytes += size;
}

export function memAge(key) {
  const hit = MEM.get(key);
  return hit ? hit.exp : 0;
}
