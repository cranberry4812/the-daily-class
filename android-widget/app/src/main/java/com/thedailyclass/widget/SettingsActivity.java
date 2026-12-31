package com.thedailyclass.widget;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class SettingsActivity extends Activity {

    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setResult(RESULT_CANCELED);

        Intent intent = getIntent();
        if (intent != null && intent.getExtras() != null) {
            appWidgetId = intent.getExtras().getInt(
                    AppWidgetManager.EXTRA_APPWIDGET_ID,
                    AppWidgetManager.INVALID_APPWIDGET_ID);
        }

        SharedPreferences sp = getSharedPreferences(DailyClassWidget.PREFS, MODE_PRIVATE);
        String savedUrl = sp.getString(DailyClassWidget.KEY_BASE_URL, DailyClassWidget.DEFAULT_URL);

        int pad = dp(24);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(pad, dp(48), pad, pad);
        root.setBackgroundColor(Color.parseColor("#FCFCFA"));

        TextView title = new TextView(this);
        title.setText("The Daily Class Widget");
        title.setTextColor(Color.parseColor("#1D4ED8"));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 26);
        title.setTypeface(null, Typeface.BOLD);
        root.addView(title);

        TextView desc = new TextView(this);
        desc.setText("\nEnter your hosted Cloudflare Pages URL so tapping the Home screen widget opens today's chapter directly. The widget works offline using the bundled 365-day schedule (Dec 31, 2026 – Dec 30, 2027).");
        desc.setTextColor(Color.parseColor("#323846"));
        desc.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        root.addView(desc);

        TextView label = new TextView(this);
        label.setText("\nSite URL (no trailing slash):");
        label.setTextColor(Color.parseColor("#161A23"));
        label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        label.setTypeface(null, Typeface.BOLD);
        root.addView(label);

        final EditText input = new EditText(this);
        input.setText(savedUrl);
        input.setHint("https://the-daily-class.duh5323.workers.dev");
        input.setSingleLine(true);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(8);
        input.setLayoutParams(lp);
        root.addView(input);

        Button saveBtn = new Button(this);
        saveBtn.setText("Save & Refresh Widget");
        saveBtn.setBackgroundColor(Color.parseColor("#1D4ED8"));
        saveBtn.setTextColor(Color.WHITE);
        LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bp.topMargin = dp(20);
        saveBtn.setLayoutParams(bp);
        saveBtn.setOnClickListener(v -> {
            String url = input.getText().toString().trim();
            if (!url.startsWith("http://") && !url.startsWith("https://")) {
                Toast.makeText(this, "Please start the URL with https://", Toast.LENGTH_SHORT).show();
                return;
            }
            if (url.endsWith("/")) url = url.substring(0, url.length() - 1);
            sp.edit().putString(DailyClassWidget.KEY_BASE_URL, url).apply();
            DailyClassWidget.refreshAll(this);
            Toast.makeText(this, "Widget updated!", Toast.LENGTH_SHORT).show();
            if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
                Intent res = new Intent();
                res.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
                setResult(RESULT_OK, res);
                finish();
            }
        });
        root.addView(saveBtn);

        Button openBtn = new Button(this);
        openBtn.setText("Open Today's Lesson");
        openBtn.setBackgroundColor(Color.parseColor("#E4472B"));
        openBtn.setTextColor(Color.WHITE);
        LinearLayout.LayoutParams op = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        op.topMargin = dp(12);
        openBtn.setLayoutParams(op);
        openBtn.setOnClickListener(v -> {
            String url = input.getText().toString().trim();
            if (url.endsWith("/")) url = url.substring(0, url.length() - 1);
            String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url + "/#day-" + today)));
        });
        root.addView(openBtn);

        TextView tip = new TextView(this);
        tip.setText("\nHow to add the widget:\nLong-press your Android Home screen → Widgets → The Daily Class → drag onto your screen.");
        tip.setTextColor(Color.parseColor("#565F70"));
        tip.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f);
        root.addView(tip);

        setContentView(root);
    }

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }
}
