package app.nexttopic.personal;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.IOException;
import java.util.Arrays;
import java.util.List;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class UnsentFilesTest {

    private UnsentFiles files;

    @Before
    public void clean() throws IOException {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        files = new UnsentFiles(context);
        for (String name : files.names()) files.remove(name);
    }

    @Test
    public void keepsTextExactly() throws IOException {
        String text = "{\"said\":\"पेज फ़ॉल्ट \uD83D\uDE00\\n\"}";
        files.put("ab12cd-0001", text);
        assertEquals(text, files.get("ab12cd-0001"));
        files.put("ab12cd-0001", "{}");
        assertEquals("{}", files.get("ab12cd-0001"));
    }

    @Test
    public void listsInOrderAndRemoves() throws IOException {
        for (String name : Arrays.asList("b", "a", "c")) files.put(name, "{}");
        assertEquals(List.of("a", "b", "c"), files.names());
        files.remove("b");
        files.remove("b");
        assertEquals(List.of("a", "c"), files.names());
        assertThrows(IOException.class, () -> files.get("b"));
    }

    @Test
    public void refusesNamesThatLeaveTheFolder() {
        for (String name : new String[] { "", "../x", "a/b", "A", "a.json", "-a", "a".repeat(81), null }) {
            assertThrows(IOException.class, () -> files.put(name, "{}"));
        }
        assertEquals(List.of(), files.names());
    }

    @Test
    public void refusesTooMuch() throws IOException {
        files.put("full", "x".repeat(UnsentFiles.MAX_BYTES));
        assertThrows(IOException.class, () -> files.put("over", "x".repeat(UnsentFiles.MAX_BYTES + 1)));
        assertEquals(List.of("full"), files.names());
    }
}
