package android.util;

/** Like Android's: ordered by key, and a key is not a position. */
public class SparseArray<T> {
    private final java.util.TreeMap<Integer, T> map = new java.util.TreeMap<>();
    public T get(int key) { return map.get(key); }
    public void put(int key, T value) { map.put(key, value); }
    public int size() { return map.size(); }
    public int keyAt(int i) { return new java.util.ArrayList<>(map.keySet()).get(i); }
    public T valueAt(int i) { return new java.util.ArrayList<>(map.values()).get(i); }
    public void clear() { map.clear(); }
}
