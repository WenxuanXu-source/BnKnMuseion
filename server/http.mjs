export function sendJson(res, status, payload, headers = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

export function readJson(req, limit = 1_000_000) {
  return new Promise((resolvePromise, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('請求內容過大。'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) {
        resolvePromise({});
        return;
      }
      try {
        resolvePromise(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('JSON 格式不正確。'));
      }
    });
    req.on('error', reject);
  });
}

export function readMultipart(req, limit = 12_000_000) {
  return new Promise((resolvePromise, reject) => {
    const contentType = String(req.headers['content-type'] || '');
    const boundaryMatch = contentType.match(/^multipart\/form-data;\s*(?:.*?;\s*)?boundary=(?:"([^"]+)"|([^;]+))/i);
    const boundary = boundaryMatch?.[1] || boundaryMatch?.[2]?.trim();
    if (!boundary || boundary.length > 200) {
      reject(new Error('上傳格式不正確。'));
      return;
    }

    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('上傳檔案過大。'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const body = Buffer.concat(chunks);
        const delimiter = Buffer.from(`--${boundary}`);
        const separator = Buffer.from(`\r\n--${boundary}`);
        const fields = {};
        const files = [];
        let cursor = body.indexOf(delimiter);
        if (cursor < 0) throw new Error('上傳內容不完整。');
        cursor += delimiter.length;

        while (cursor < body.length) {
          if (body.subarray(cursor, cursor + 2).toString() === '--') break;
          if (body.subarray(cursor, cursor + 2).toString() !== '\r\n') throw new Error('上傳格式不正確。');
          cursor += 2;
          const headerEnd = body.indexOf('\r\n\r\n', cursor);
          if (headerEnd < 0) throw new Error('上傳標頭不完整。');
          const headers = Object.fromEntries(body.subarray(cursor, headerEnd).toString('utf8').split('\r\n').map((line) => {
            const colon = line.indexOf(':');
            return colon < 0 ? [] : [line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim()];
          }).filter((entry) => entry.length === 2));
          const disposition = headers['content-disposition'] || '';
          const name = disposition.match(/(?:^|;\s*)name="([^"]*)"/i)?.[1];
          const filename = disposition.match(/(?:^|;\s*)filename="([^"]*)"/i)?.[1];
          const dataStart = headerEnd + 4;
          const dataEnd = body.indexOf(separator, dataStart);
          if (!name || dataEnd < 0) throw new Error('上傳內容不完整。');
          const data = body.subarray(dataStart, dataEnd);
          if (filename !== undefined) {
            files.push({ field: name, name: filename, type: headers['content-type'] || 'application/octet-stream', data });
          } else {
            fields[name] = data.toString('utf8');
          }
          cursor = dataEnd + separator.length;
        }
        resolvePromise({ fields, files });
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

export function methodNotAllowed(res, allowed) {
  res.setHeader('Allow', allowed.join(', '));
  sendJson(res, 405, { error: '不支援的請求方法。' });
}
