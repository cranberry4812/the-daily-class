package com.thedailyclass.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class DailyClassWidget extends AppWidgetProvider {

    public static final String PREFS = "daily_class_prefs";
    public static final String KEY_BASE_URL = "base_url";
    public static final String DEFAULT_URL = "https://the-daily-class.duh5323.workers.dev";

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) {
            updateWidget(context, mgr, id);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        if (Intent.ACTION_DATE_CHANGED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            refreshAll(context);
        }
    }

    public static void refreshAll(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        ComponentName cn = new ComponentName(context, DailyClassWidget.class);
        int[] ids = mgr.getAppWidgetIds(cn);
        for (int id : ids) {
            updateWidget(context, mgr, id);
        }
    }

    static String readAsset(Context ctx, String name) throws Exception {
        InputStream is = ctx.getAssets().open(name);
        BufferedReader br = new BufferedReader(new InputStreamReader(is, "UTF-8"));
        StringBuilder sb = new StringBuilder();
        String line;
        while ((line = br.readLine()) != null) sb.append(line);
        br.close();
        return sb.toString();
    }

    static void updateWidget(Context context, AppWidgetManager mgr, int widgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_daily_class);
        String todayIso = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        String displayDate = new SimpleDateFormat("EEE, MMM d", Locale.US).format(new Date());

        String dayLabel = "DAY 1 OF 365";
        String subject = "DAILY CLASS";
        String countryName = "The Daily Class";
        String topic = "Open to begin today's lesson";
        String targetDate = todayIso;

        try {
            JSONArray sched = new JSONArray(readAsset(context, "schedule.json"));
            JSONObject countries = new JSONObject(readAsset(context, "countries.json"));
            JSONObject picked = sched.getJSONObject(0);
            String lastDate = sched.getJSONObject(sched.length() - 1).getString("d");

            if (todayIso.compareTo(picked.getString("d")) >= 0 && todayIso.compareTo(lastDate) <= 0) {
                for (int i = 0; i < sched.length(); i++) {
                    JSONObject row = sched.getJSONObject(i);
                    if (todayIso.equals(row.getString("d"))) {
                        picked = row;
                        break;
                    }
                }
            } else if (todayIso.compareTo(lastDate) > 0) {
                picked = sched.getJSONObject(sched.length() - 1);
            }

            int dayNum = picked.getInt("n");
            targetDate = picked.getString("d");
            subject = picked.getString("t").toUpperCase(Locale.US);
            topic = picked.getString("topic");
            String cc = picked.getString("c");
            dayLabel = "DAY " + dayNum + " OF 365";
            if (countries.has(cc)) {
                countryName = countries.getJSONObject(cc).getString("name");
            } else {
                countryName = cc;
            }
            Date parsed = new SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(targetDate);
            if (parsed != null) {
                displayDate = new SimpleDateFormat("EEE, MMM d", Locale.US).format(parsed);
            }
        } catch (Exception ignored) {
        }

        views.setTextViewText(R.id.widget_day, dayLabel);
        views.setTextViewText(R.id.widget_subject, subject);
        views.setTextViewText(R.id.widget_date, displayDate);
        views.setTextViewText(R.id.widget_country, countryName);
        views.setTextViewText(R.id.widget_topic, topic);

        SharedPreferences sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String baseUrl = sp.getString(KEY_BASE_URL, DEFAULT_URL).trim();
        if (baseUrl.endsWith("/")) baseUrl = baseUrl.substring(0, baseUrl.length() - 1);
        String openUrl = baseUrl + "/#day-" + targetDate;

        Intent openIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(openUrl));
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getActivity(context, widgetId, openIntent, flags);
        views.setOnClickPendingIntent(R.id.widget_root, pi);

        mgr.updateAppWidget(widgetId, views);
    }
}
