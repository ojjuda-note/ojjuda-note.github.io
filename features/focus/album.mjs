const db = new Promise((resolve, reject) => {
  const request = indexedDB.open('ojjuda-focus-album', 1);
  request.onupgradeneeded = () => {
    const albums = request.result.createObjectStore('photos', {keyPath: 'id'});
    albums.createIndex('time', 'time');
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
}).catch(() => null);

async function change(mode, operation) {
  const database = await db;
  if (!database) throw new Error('storage');
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('photos', mode);
    const request = operation(transaction.objectStore('photos'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

export const readAlbum = () => change('readonly', store => store.index('time').getAll());
export const savePhoto = photo => change('readwrite', store => store.put(photo));
