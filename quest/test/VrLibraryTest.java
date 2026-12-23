import com.igalia.wolvic.vrlibrary.VrFilm;
import com.igalia.wolvic.vrlibrary.VrMemory;
import com.igalia.wolvic.vrlibrary.VrShape;
import com.igalia.wolvic.vrlibrary.VrShelves;
import com.igalia.wolvic.vrlibrary.VrStated;
import com.igalia.wolvic.vrlibrary.VrTitle;

import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** Cue's VR Library on a computer: what shape a film is, its title, the sections, and what is remembered. */
public class VrLibraryTest {
    static int checks;

    static void same(String aWhat, Object aExpected, Object aGot) {
        checks++;
        if (!String.valueOf(aExpected).equals(String.valueOf(aGot))) {
            throw new AssertionError(aWhat + ": expected " + aExpected + ", got " + aGot);
        }
    }

    static void shape(String aName, int aWidth, int aHeight, int aShape, int aPacking) {
        shape(aName, "", aWidth, aHeight, aShape, aPacking);
    }

    static void shape(String aName, String aFolder, int aWidth, int aHeight, int aShape, int aPacking) {
        VrShape got = VrShape.guess(aName, aFolder, aWidth, aHeight);
        same(aFolder + "/" + aName + " " + aWidth + "x" + aHeight, aShape + " " + aPacking, got.shape + " " + got.packing);
    }

    static void title(String aName, String aTitle) {
        same(aName, aTitle, VrTitle.of(aName));
    }

    static VrFilm film(String aName, String aPath, long aAdded, long aLength) {
        VrFilm film = new VrFilm("k:" + aPath + "/" + aName, "content://x/" + aName, aName, aPath.replaceAll(".*/", ""), aPath, 1, aAdded);
        film.length = aLength;
        return film;
    }

    static String shown(List<VrShelves.Shelf> aShelves) {
        List<String> out = new ArrayList<>();
        for (VrShelves.Shelf shelf : aShelves) {
            List<String> names = new ArrayList<>();
            for (VrFilm film : shelf.films) names.add(film.title);
            out.add(shelf.section + (shelf.folder.isEmpty() ? "" : " " + shelf.folder) + "=" + String.join(",", names));
        }
        return String.join(" | ", out);
    }

    static byte[] box(String aName, byte[]... aInside) throws Exception {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        for (byte[] part : aInside) body.write(part);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        DataOutputStream data = new DataOutputStream(out);
        data.writeInt(body.size() + 8);
        data.write(aName.getBytes(StandardCharsets.ISO_8859_1));
        data.write(body.toByteArray());
        return out.toByteArray();
    }

    static byte[] ints(int... aValues) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (int value : aValues) new DataOutputStream(out).writeInt(value);
        return out.toByteArray();
    }

    static String stated(byte[]... aFile) throws Exception {
        Path file = Files.createTempFile("cue-vr", ".mp4");
        try {
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            for (byte[] part : aFile) all.write(part);
            Files.write(file, all.toByteArray());
            try (FileChannel channel = FileChannel.open(file)) {
                VrShape shape = VrStated.read(channel);
                return shape == null ? "nothing" : shape.shape + " " + shape.packing;
            }
        } finally {
            Files.delete(file);
        }
    }

    static byte[] movie(byte[]... aInPicture) throws Exception {
        byte[][] inside = new byte[aInPicture.length + 1][];
        inside[0] = new byte[78];
        System.arraycopy(aInPicture, 0, inside, 1, aInPicture.length);
        return box("moov", box("mvhd", new byte[100]), box("trak", box("tkhd", new byte[84]), box("mdia", box("minf", box("stbl",
                box("stsd", ints(0, 1), box("hvc1", inside)))))));
    }

    static byte[] xml(String aText) throws Exception {
        return box("uuid", ints(0xffcc8263, 0xf8554a93, 0x8814587a, 0x02521fdd), aText.getBytes(StandardCharsets.UTF_8));
    }

    public static void main(String[] aArgs) throws Exception {
        // The cases of cinema.test.js, as files. Where the page's player leaves the eyes to the shape, so do these.
        shape("VR180_SBS.webm", 3840, 1920, VrShape.HALF_3D, VrShape.SBS);
        shape("VR180_TB.mp4", 2048, 4096, VrShape.HALF_3D, VrShape.TB);
        shape("VR180_mono.mpd", 4096, 2048, VrShape.HALF, VrShape.MONO);
        shape("360_SBS.mp4", 7680, 1920, VrShape.SPHERE_3D, VrShape.SBS);
        shape("360_top-bottom.m3u8", 4096, 4096, VrShape.SPHERE_3D, VrShape.TB);
        shape("movie.mp4", 3840, 1920, VrShape.FLAT, VrShape.MONO);
        shape("movie-360p.mp4", 640, 360, VrShape.FLAT, VrShape.MONO);
        shape("video-3d.mp4", 1920, 1080, VrShape.FLAT, VrShape.MONO);
        shape("fisheye_180_lr.mp4", 4000, 2000, VrShape.FISHEYE_3D, VrShape.SBS);
        // Names films really have.
        shape("Reef_180_180x180_3dh_LR.mp4", 5760, 2880, VrShape.HALF_3D, VrShape.SBS);
        shape("Reef_LR_180.mp4", 7680, 3840, VrShape.HALF_3D, VrShape.SBS);
        shape("Peak_TB_360.mp4", 5760, 5760, VrShape.SPHERE_3D, VrShape.TB);
        shape("Peak_360_TB_8K.mp4", 7680, 7680, VrShape.SPHERE_3D, VrShape.TB);
        shape("Stage_MKX200.mp4", 8192, 4096, VrShape.FISHEYE_3D, VrShape.SBS);
        shape("Stage_FISHEYE190.mp4", 8192, 4096, VrShape.FISHEYE_3D, VrShape.SBS);
        shape("Stage_fisheye_mono.mp4", 4096, 4096, VrShape.FISHEYE, VrShape.MONO);
        shape("Film.SBS.mkv", 1920, 1080, VrShape.FLAT_SBS, VrShape.SBS);
        shape("Film.HSBS.1080p.mkv", 1920, 1080, VrShape.FLAT_SBS, VrShape.SBS);
        shape("Film_OU.mkv", 1920, 2160, VrShape.FLAT_TB, VrShape.TB);
        shape("Film.H-OU.mkv", 1920, 1080, VrShape.FLAT_TB, VrShape.TB);
        shape("walk.vr180.mp4", 5760, 2880, VrShape.HALF_3D, VrShape.SBS);
        shape("walk_vr180.mp4", 0, 0, VrShape.HALF, VrShape.MONO);
        shape("clip_3840x2160_360_mono.mp4", 3840, 1920, VrShape.SPHERE, VrShape.MONO);
        shape("clip_360\u00b0.mp4", 3840, 1920, VrShape.SPHERE, VrShape.MONO);
        shape("FB360_TB.mp4", 4096, 4096, VrShape.SPHERE_3D, VrShape.TB);
        shape("GX010360.MP4", 3840, 2160, VrShape.FLAT, VrShape.MONO);
        shape("clip 1360p 60fps.mp4", 1920, 1080, VrShape.FLAT, VrShape.MONO);
        shape("Alright 2TB backup.mp4", 1920, 1080, VrShape.FLAT, VrShape.MONO);
        shape("Wide 3D.mkv", 3840, 1080, VrShape.FLAT_SBS, VrShape.SBS);
        // The folder is asked when the name says nothing, and never when it does.
        shape("scuba.mp4", "180 3D", 5760, 2880, VrShape.HALF_3D, VrShape.SBS);
        shape("scuba.mp4", "180 3D", 2880, 5760, VrShape.HALF_3D, VrShape.TB);
        shape("scuba.mp4", "360 3D", 4096, 4096, VrShape.SPHERE_3D, VrShape.TB);
        shape("scuba.mp4", "360", 3840, 1920, VrShape.SPHERE, VrShape.MONO);
        shape("scuba.mp4", "3D Films", 1920, 1080, VrShape.FLAT_SBS, VrShape.SBS);
        shape("scuba.mp4", "Films", 1920, 1080, VrShape.FLAT, VrShape.MONO);
        shape("scuba_360.mp4", "180 3D", 3840, 1920, VrShape.SPHERE, VrShape.MONO);
        shape("scuba_2D.mp4", "180 3D", 1920, 1080, VrShape.FLAT, VrShape.MONO);
        // Nothing but the size.
        shape("VID_0001.mp4", 7680, 3840, VrShape.HALF_3D, VrShape.SBS);
        shape("VID_0001.mp4", 5760, 5760, VrShape.SPHERE_3D, VrShape.TB);
        shape("VID_0001.mp4", 1080, 1080, VrShape.FLAT, VrShape.MONO);
        same("eyes the other way round", true, VrShape.guess("a_180_RL.mp4", "", 5760, 2880).swapEyes);
        same("a wide lens", 200f / 180f, VrShape.guess("a_MKX200.mp4", "", 8192, 4096).lens);
        // Squeezed 3D films are pulled back to their own proportions, and only those.
        same("half side by side", 2f, VrShape.squeeze(VrShape.FLAT_SBS, VrShape.SBS, 1920, 1080));
        same("full side by side", 1f, VrShape.squeeze(VrShape.FLAT_SBS, VrShape.SBS, 3840, 1080));
        same("half top and bottom", 0.5f, VrShape.squeeze(VrShape.FLAT_TB, VrShape.TB, 1920, 1080));
        same("full top and bottom", 1f, VrShape.squeeze(VrShape.FLAT_TB, VrShape.TB, 1920, 2160));
        same("180 is left alone", 1f, VrShape.squeeze(VrShape.HALF_3D, VrShape.SBS, 3840, 1920));
        same("a shape with one eye has no eyes to lay out", 0, new VrShape(VrShape.HALF, VrShape.SBS, true, 1f).packing);

        title("Reef_Dive_180_180x180_3dh_LR_8K.mp4", "Reef Dive");
        title("Ocean Floor_180_LR_8K.mp4", "Ocean Floor");
        title("Peak-TB-360.mp4", "Peak");
        title("The.Long.Way.2019.1080p.HSBS.x264.mkv", "The Long Way 2019");
        title("Mr. Smith Goes_360_mono.mp4", "Mr. Smith Goes");
        title("walk.vr180.mp4", "walk");
        title("Stage_MKX200.mp4", "Stage");
        title("Stage [FISHEYE190] (SBS).mp4", "Stage");
        title("Apollo 13.mp4", "Apollo 13");
        title("180_LR.mp4", "180 LR");
        title("GX010042.MP4", "GX010042");
        title("\u0c95\u0ca8\u0ccd\u0ca8\u0ca1_180_LR.mp4", "\u0c95\u0ca8\u0ccd\u0ca8\u0ca1");
        title("Movie 4K 3D.mkv", "Movie");
        title("Song in 3 parts.mov", "Song in 3 parts");
        same("8K", "8K", VrTitle.size(7680, 3840));
        same("6K tall", "6K", VrTitle.size(3072, 6144));
        same("small", "", VrTitle.size(640, 360));
        same("time", "1:02:03", VrTitle.time(3723000));
        same("short time", "4:05", VrTitle.time(245000));
        same("a video", true, VrTitle.isVideo("a.MKV"));
        same("no video", false, VrTitle.isVideo("a.srt"));
        same("a Mac's shadow file", false, VrTitle.isVideo("._a.mp4"));

        long day = 24L * 60 * 60 * 1000, now = 1000 * day;
        VrFilm dive = film("Dive_180_LR.mp4", "Movies/Sea", now - 2 * day, 600_000);
        VrFilm peak = film("Peak_360_mono.mp4", "Movies", now - 90 * day, 60_000);
        VrFilm ten = film("Lesson 10.mp4", "Movies/Lessons", now - 50 * day, 300_000);
        VrFilm two = film("Lesson 2.mp4", "Movies/Lessons", now - 60 * day, 900_000);
        VrFilm stereo = film("Dance_HSBS.mkv", "Movies", now - 70 * day, -1);
        List<VrFilm> all = Arrays.asList(peak, ten, two, stereo, dive);
        same("by date, empty sections hidden",
                "RECENT=Dive | HALF=Dive | SPHERE=Peak | FILMS_3D=Dance | FILMS=Lesson 10,Lesson 2 | FOLDER Movies=Dance,Peak | FOLDER Movies/Lessons=Lesson 10,Lesson 2 | FOLDER Movies/Sea=Dive",
                shown(VrShelves.shelves(all, VrShelves.Sort.DATE, "", true, now)));
        two.position = 100_000;
        two.seenAt = 5;
        peak.position = 40_000;
        peak.seenAt = 9;
        ten.favourite = true;
        String remembered = shown(VrShelves.shelves(all, VrShelves.Sort.NAME, "", true, now));
        same("the last watched first, names in counting order", true, remembered.startsWith("CONTINUE=Peak,Lesson 2 | RECENT=Dive")
                && remembered.contains("FILMS=Lesson 2,Lesson 10") && remembered.contains("FAVOURITES=Lesson 10"));
        same("never in Vanish", false, shown(VrShelves.shelves(all, VrShelves.Sort.NAME, "", false, now)).contains("CONTINUE"));
        same("longest first, unknown last", true, shown(VrShelves.shelves(Arrays.asList(stereo, film("A_SBS.mkv", "Movies", 1, 5), film("B_SBS.mkv", "Movies", 1, 9)),
                VrShelves.Sort.LENGTH, "", true, now)).startsWith("FILMS_3D=B,A,Dance"));
        same("search by words in any order", "FILMS=Lesson 10 | FAVOURITES=Lesson 10 | FOLDER Movies/Lessons=Lesson 10",
                shown(VrShelves.shelves(all, VrShelves.Sort.NAME, "10 less", true, now)));
        same("search by shape", "RECENT=Dive | HALF=Dive | FOLDER Movies/Sea=Dive", shown(VrShelves.shelves(all, VrShelves.Sort.NAME, " 180 ", true, now)));
        same("search with no answer", "", shown(VrShelves.shelves(all, VrShelves.Sort.NAME, "zebra", true, now)));
        peak.chosen = peak.as(VrShape.HALF);
        same("a chosen shape moves the film", true, shown(VrShelves.shelves(all, VrShelves.Sort.NAME, "", true, now)).contains("HALF=Dive,Peak"));
        List<VrFilm> row = Arrays.asList(two, ten, dive);
        same("next", "Lesson 10", VrShelves.beside(row, two.key, 1).title);
        same("previous", "Lesson 2", VrShelves.beside(row, ten.key, -1).title);
        same("after the last", null, VrShelves.beside(row, dive.key, 1));
        same("not in the row", null, VrShelves.beside(row, "k", 1));
        List<VrFilm> many = new ArrayList<>();
        for (int i = 0; i < 5000; i++) many.add(film("Clip " + i + ".mp4", "Movies/" + i % 40, now - i, i));
        long before = System.nanoTime();
        VrShelves.shelves(many, VrShelves.Sort.NAME, "", true, now);
        same("5,000 films in under a second", true, System.nanoTime() - before < 1_000_000_000L);

        // The size, the eyes and the swap are kept when only the shape is changed.
        VrFilm mark = film("Mark_180_TB.mp4", "Movies", 1, 1);
        same("top and bottom is kept", "6 2", mark.as(VrShape.SPHERE_3D).shape + " " + mark.as(VrShape.SPHERE_3D).packing);
        same("a flat 3D film has its own", "1 1", mark.as(VrShape.FLAT_SBS).shape + " " + mark.as(VrShape.FLAT_SBS).packing);

        long hour = 3_600_000;
        same("not the first half minute", 0L, VrMemory.keep(29_999, hour));
        same("from there on", 30_000L, VrMemory.keep(30_000, hour));
        same("not the last fiftieth", 0L, VrMemory.keep((long) (hour * .98), hour));
        same("just before it", (long) (hour * .979), VrMemory.keep((long) (hour * .979), hour));
        same("length not known", 50_000L, VrMemory.keep(50_000, -1));
        same("watched", true, VrMemory.isWatched((long) (hour * .98), hour));
        same("not watched", false, VrMemory.isWatched(hour / 2, hour));
        same("goes on from there", 60_000L, VrMemory.resume(60_000, hour, true, false));
        same("History off starts at the beginning", 0L, VrMemory.resume(60_000, hour, false, false));
        same("Vanish starts at the beginning", 0L, VrMemory.resume(60_000, hour, true, true));
        same("History off remembers nothing", false, VrMemory.mayRemember(false, false));
        same("Vanish remembers nothing", false, VrMemory.mayRemember(true, true));
        same("Vanish writes nothing at all", false, VrMemory.mayWrite(true));

        // What a file says about itself.
        byte[] picture = box("mdat", new byte[5000]);
        byte[] whole = box("sv3d", box("svhd", new byte[5]), box("proj", box("prhd", new byte[16]), box("equi", ints(0, 0, 0, 0, 0))));
        byte[] half = box("sv3d", box("proj", box("equi", ints(0, 0, 0, 0x40000000, 0x40000000))));
        byte[] sbs = box("st3d", ints(0), new byte[]{2}), tb = box("st3d", ints(0), new byte[]{1}), one = box("st3d", ints(0), new byte[]{0});
        same("no marks", "nothing", stated(picture, movie()));
        same("360", "5 0", stated(picture, movie(one, whole)));
        same("360, one eye above the other", "6 2", stated(movie(tb, whole), picture));
        same("180 side by side", "4 1", stated(picture, movie(sbs, half)));
        same("a flat 3D film", "1 1", stated(picture, movie(sbs)));
        String head = "<rdf:SphericalVideo><GSpherical:Spherical>true</GSpherical:Spherical><GSpherical:ProjectionType>equirectangular</GSpherical:ProjectionType>";
        same("the older marks", "6 2", stated(picture, box("moov", box("trak", xml(head + "<GSpherical:StereoMode>top-bottom</GSpherical:StereoMode>")))));
        same("the older marks, 180", "4 1", stated(box("moov", box("trak", xml(head + "<GSpherical:StereoMode>left-right</GSpherical:StereoMode>"
                + "<GSpherical:CroppedAreaImageWidthPixels>2880</GSpherical:CroppedAreaImageWidthPixels><GSpherical:FullPanoWidthPixels>5760</GSpherical:FullPanoWidthPixels>")))));
        byte[] cut = movie(sbs, half);
        same("a file cut short", "nothing", stated(Arrays.copyOf(cut, cut.length / 2)));
        same("no video at all", "nothing", stated("this is not a film, whatever its name says".getBytes(StandardCharsets.UTF_8)));
        same("empty", "nothing", stated(new byte[0]));
        System.out.println("VR Library: " + checks + " checks passed");
    }
}
