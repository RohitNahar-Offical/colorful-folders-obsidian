/**
 * Fixed-capacity O(1) LRU Cache backed by an index-based doubly-linked list
 * using Int32Array pointers to eliminate Map delete/set churn and iterator
 * allocations on hot-path lookups and evictions.
 */
export class LRUCache<K, V> {
    private readonly capacity: number;
    private readonly keyToIdx = new Map<K, number>();
    private readonly keysArr: Array<K | undefined>;
    private readonly valuesArr: Array<V | undefined>;
    private readonly prev: Int32Array;
    private readonly next: Int32Array;
    private readonly freeSlots: Int32Array;
    private freeTop = 0;
    private allocated = 0;
    private head = -1; // Most-recently used
    private tail = -1; // Least-recently used

    constructor(capacity: number) {
        this.capacity = Math.max(0, capacity | 0);
        this.keysArr = new Array<K | undefined>(this.capacity);
        this.valuesArr = new Array<V | undefined>(this.capacity);
        this.prev = new Int32Array(this.capacity).fill(-1);
        this.next = new Int32Array(this.capacity).fill(-1);
        this.freeSlots = new Int32Array(this.capacity);
    }

    public get(key: K): V | undefined {
        const idx = this.keyToIdx.get(key);
        if (idx === undefined) return undefined;
        if (idx !== this.head) {
            this.moveToHead(idx);
        }
        return this.valuesArr[idx];
    }

    public set(key: K, value: V): void {
        if (this.capacity <= 0) return;

        const existingIdx = this.keyToIdx.get(key);
        if (existingIdx !== undefined) {
            this.valuesArr[existingIdx] = value;
            if (existingIdx !== this.head) {
                this.moveToHead(existingIdx);
            }
            return;
        }

        let idx: number;
        if (this.freeTop > 0) {
            idx = this.freeSlots[--this.freeTop];
        } else if (this.allocated < this.capacity) {
            idx = this.allocated++;
        } else {
            // Evict LRU (tail) and reuse its slot in O(1)
            idx = this.tail;
            const evictedKey = this.keysArr[idx];
            if (evictedKey !== undefined) {
                this.keyToIdx.delete(evictedKey);
            }
            this.unlink(idx);
        }

        this.keysArr[idx] = key;
        this.valuesArr[idx] = value;
        this.keyToIdx.set(key, idx);
        this.insertAtHead(idx);
    }

    public has(key: K): boolean {
        return this.keyToIdx.has(key);
    }

    public delete(key: K): boolean {
        const idx = this.keyToIdx.get(key);
        if (idx === undefined) return false;
        this.keyToIdx.delete(key);
        this.unlink(idx);
        this.keysArr[idx] = undefined;
        this.valuesArr[idx] = undefined;
        this.freeSlots[this.freeTop++] = idx;
        return true;
    }

    public clear(): void {
        this.keyToIdx.clear();
        this.keysArr.fill(undefined);
        this.valuesArr.fill(undefined);
        this.prev.fill(-1);
        this.next.fill(-1);
        this.freeTop = 0;
        this.allocated = 0;
        this.head = -1;
        this.tail = -1;
    }

    public *keys(): IterableIterator<K> {
        // Yield from LRU (tail) to MRU (head) to match Map insertion order
        let curr = this.tail;
        while (curr !== -1) {
            const nextNode = this.prev[curr];
            const k = this.keysArr[curr];
            if (k !== undefined) yield k;
            curr = nextNode;
        }
    }

    public get size(): number {
        return this.keyToIdx.size;
    }

    private insertAtHead(idx: number): void {
        this.prev[idx] = -1;
        this.next[idx] = this.head;
        if (this.head !== -1) {
            this.prev[this.head] = idx;
        }
        this.head = idx;
        if (this.tail === -1) {
            this.tail = idx;
        }
    }

    private unlink(idx: number): void {
        const p = this.prev[idx];
        const n = this.next[idx];
        if (p !== -1) {
            this.next[p] = n;
        } else {
            this.head = n;
        }
        if (n !== -1) {
            this.prev[n] = p;
        } else {
            this.tail = p;
        }
        this.prev[idx] = -1;
        this.next[idx] = -1;
    }

    private moveToHead(idx: number): void {
        this.unlink(idx);
        this.insertAtHead(idx);
    }
}
