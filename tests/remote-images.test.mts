import assert from 'node:assert/strict';
import test from 'node:test';
import { trustedImageRedirectUrl, trustedImageUrl } from '../lib/remote-images.ts';

test('accepts only trusted HTTPS image hosts', () => {
  assert.equal(trustedImageUrl('https://images.metmuseum.org/CRDImages/ep/original/example.jpg')?.hostname, 'images.metmuseum.org');
  assert.equal(trustedImageUrl('https://upload.wikimedia.org/example.jpg')?.hostname, 'upload.wikimedia.org');
  assert.equal(trustedImageUrl('https://covers.openlibrary.org/b/id/8019310-L.jpg')?.hostname, 'covers.openlibrary.org');
  assert.equal(trustedImageUrl('https://books.google.com/books/content?id=example')?.hostname, 'books.google.com');
  assert.equal(trustedImageUrl('https://books.googleusercontent.com/books/content?id=example')?.hostname, 'books.googleusercontent.com');
  assert.equal(trustedImageUrl('https://ids.si.edu/ids/deliveryService?id=NMAH-2006-3855&max_w=800')?.hostname, 'ids.si.edu');
  assert.equal(trustedImageUrl('https://example.com/image.jpg'), null);
  assert.equal(trustedImageUrl('http://images.metmuseum.org/image.jpg'), null);
  assert.equal(trustedImageUrl('https://images.metmuseum.org@evil.example/image.jpg'), null);
});

test('allows only the bounded Open Library cover archive redirect', () => {
  const coverUrl = new URL('https://covers.openlibrary.org/b/id/8019310-L.jpg');
  const archiveUrl = new URL(
    'https://archive.org/download/l_covers_0008/l_covers_0008_01.zip/0008019310-L.jpg',
  );
  assert.equal(
    trustedImageRedirectUrl(
      coverUrl,
      archiveUrl.toString(),
    )?.hostname,
    'archive.org',
  );
  assert.equal(
    trustedImageRedirectUrl(
      archiveUrl,
      'https://ia902809.us.archive.org/view_archive.php?archive=cover.zip&file=cover.jpg',
    )?.hostname,
    'ia902809.us.archive.org',
  );
  assert.equal(trustedImageUrl('https://archive.org/download/file.jpg'), null);
  assert.equal(trustedImageRedirectUrl(coverUrl, 'https://evil.example/image.jpg'), null);
  assert.equal(
    trustedImageRedirectUrl(new URL('https://images.metmuseum.org/image.jpg'), 'https://archive.org/download/file.jpg'),
    null,
  );
});
