package app.nexttopic.personal;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.content.SharedPreferences;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class KeyVaultTest {

    private static final String MADE_UP = "made-up-key-for-this-test-0001";
    private Context context;
    private KeyVault vault;

    @Before
    public void clean() {
        context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        prefs().edit().clear().commit();
        vault = new KeyVault(context);
    }

    private SharedPreferences prefs() {
        return context.getSharedPreferences("vault", Context.MODE_PRIVATE);
    }

    @Test
    public void keepsAKeyAndForgetsIt() throws Exception {
        assertNull(vault.get("github"));
        vault.put("github", MADE_UP);
        assertEquals(MADE_UP, new KeyVault(context).get("github"));
        vault.put("github", "second");
        assertEquals("second", vault.get("github"));
        vault.remove("github");
        assertNull(vault.get("github"));
    }

    @Test
    public void anAddedServiceHasItsKeyUnderItsExactAddress() throws Exception {
        String address = "https://api.made-up.example/v1";
        assertTrue(PhonePlugin.isVaultName(address));
        for (String wrong : new String[] { null, "", "elsewhere", "http://api.made-up.example", "https://", "https://a b.example", "https://a.example\n" }) {
            assertFalse(PhonePlugin.isVaultName(wrong));
        }
        vault.put(address, MADE_UP);
        assertEquals(MADE_UP, new KeyVault(context).get(address));
        assertNull(vault.get(address + "/"));
        vault.remove(address);
        assertNull(vault.get(address));
    }

    @Test
    public void nothingReadableIsStored() throws Exception {
        vault.put("google", MADE_UP);
        String stored = prefs().getString("google", "");
        assertFalse(stored.contains(MADE_UP));
        String decoded = new String(android.util.Base64.decode(stored, android.util.Base64.NO_WRAP), "ISO-8859-1");
        assertFalse(decoded.contains(MADE_UP));
    }

    @Test
    public void aDamagedKeyIsReportedNotReturned() throws Exception {
        vault.put("meta", MADE_UP);
        String stored = prefs().getString("meta", "");
        char last = stored.charAt(20) == 'A' ? 'B' : 'A';
        prefs().edit().putString("meta", stored.substring(0, 20) + last + stored.substring(21)).commit();
        assertThrows(KeyVault.Unreadable.class, () -> vault.get("meta"));
        prefs().edit().putString("meta", "").commit();
        assertThrows(KeyVault.Unreadable.class, () -> vault.get("meta"));
    }
}
