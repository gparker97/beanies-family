/**
 * The document fingerprint behind "one bean per document" (#95 WP3).
 *
 * The managed proxy opens a short-lived PASS on a charged read that names a document
 * (`doc: { id }`, cleartext in the outer envelope) and lets every later statement page read of the
 * SAME document through without another bean. The id is the only thing tying those reads
 * together, so it must be the same for every read of one document and different for any other:
 * a SHA-256 of the document's own bytes, taken from the input BEFORE any page is rendered or any
 * photo compressed (those outputs differ between the classify read and the page reads; the file
 * does not).
 *
 *   - pdf:      the file's bytes;
 *   - image:    each photo's bytes, in order;
 *   - text:     the text;
 *   - prepared: the prepared payload (a correction of photos or text re-sends exactly this).
 *
 * Lowercase hex, 64 characters: exactly the proxy's `DOC_ID_RE`. A hash of bytes says nothing
 * about the content.
 *
 * Never throws. A device that cannot hash (no `crypto.subtle`, an unreadable file) reads with no
 * id: every page then costs its own bean, the pre-pass behaviour, and the event says why.
 */
import { sha256HexOfBytes, sha256HexOfParts } from '@/utils/encoding';
import { logEvent } from '@/services/telemetry/logEvent';
import type { StatementInput } from './statementExtraction';

export async function documentId(input: StatementInput | null): Promise<string | null> {
  if (!input) return null;
  try {
    switch (input.kind) {
      case 'pdf':
        return await sha256HexOfBytes(await input.file.arrayBuffer());
      case 'image': {
        if (input.files.length === 1)
          return await sha256HexOfBytes(await input.files[0]!.arrayBuffer());
        const each: string[] = [];
        for (const file of input.files) each.push(await sha256HexOfBytes(await file.arrayBuffer()));
        return await sha256HexOfParts(['i:', ...each], '\n');
      }
      case 'text':
        return await sha256HexOfParts(['t:', input.text]);
      case 'prepared':
        return input.source.kind === 'text'
          ? await sha256HexOfParts(['t:', input.source.text])
          : await sha256HexOfParts(['i:', ...input.source.imageDataUrls], '\n');
    }
  } catch (err) {
    logEvent({
      level: 'warn',
      surface: 'read-preflight',
      message: 'document fingerprint failed; the read goes ahead without one (no pass)',
      context: { action: 'doc_id_failed', kind: input.kind },
      error: err,
    });
    return null;
  }
}
