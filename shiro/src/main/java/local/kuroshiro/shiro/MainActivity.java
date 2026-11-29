package local.kuroshiro.shiro;
import android.app.Activity;
import android.os.Bundle;
import android.widget.TextView;
import android.view.Gravity;
public class MainActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        TextView text = new TextView(this);
        text.setText(getString(R.string.instructions, getApplicationInfo().loadLabel(getPackageManager())));
        text.setGravity(Gravity.CENTER); text.setTextSize(18); setContentView(text);
    }
}
