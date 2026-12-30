import type { Reference } from './types'

export type StoredPose = Omit<Reference, 'src'> & { blob: Blob }

let database: Promise<IDBDatabase> | undefined

function openStore() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('pose-twin', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('photos', { keyPath: 'id' })
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close()
        database = undefined
      }
      resolve(request.result)
    }
    request.onerror = () => {
      database = undefined
      reject(request.error)
    }
    request.onblocked = () => {
      database = undefined
      reject(new Error('열려 있는 다른 포즈 트윈 탭을 닫아 주세요.'))
    }
  })
}

async function transact<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openStore()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('photos', mode)
    const request = action(tx.objectStore('photos'))
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error || request.error)
    tx.onerror = () => reject(tx.error || request.error)
  })
}

export const readPhotos = () => transact<StoredPose[]>('readonly', store => store.getAll())
export const savePhoto = (pose: StoredPose) => transact('readwrite', store => store.put(pose))
export const deletePhoto = (id: string) => transact('readwrite', store => store.delete(id))
export const clearPhotos = () => transact('readwrite', store => store.clear())

export function photoReference({ blob, ...pose }: StoredPose): Reference {
  return { ...pose, src: URL.createObjectURL(blob) }
}
