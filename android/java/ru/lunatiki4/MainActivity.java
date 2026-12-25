package ru.lunatiki4;

import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;

/** Оболочка для Android: игра лежит внутри приложения и работает без интернета */
public class MainActivity extends Activity {
  private WebView web;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    web = new WebView(this);
    web.setBackgroundColor(0xFF05070C);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true); // сохранения
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setSupportZoom(false);
    s.setTextZoom(100); // крупный системный шрифт не должен ломать экраны
    web.addJavascriptInterface(this, "LunatikiApp"); // кнопка «Выход» в меню игры
    setContentView(web);
    web.loadUrl("file:///android_asset/game.html");
  }

  @Override
  public void onWindowFocusChanged(boolean focus) {
    super.onWindowFocusChanged(focus);
    if (focus)
      web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
          | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
  }

  @Override
  protected void onPause() {
    super.onPause();
    // Свернули игру: ставим на паузу и глушим звук
    web.evaluateJavascript("window.dispatchEvent(new Event('blur'))", null);
    web.onPause();
    web.pauseTimers();
  }

  @Override
  protected void onResume() {
    super.onResume();
    web.resumeTimers();
    web.onResume();
  }

  @JavascriptInterface
  public void exit() {
    runOnUiThread(new Runnable() {
      @Override
      public void run() {
        finishAndRemoveTask();
      }
    });
  }

  @Override
  public void onBackPressed() {
    web.evaluateJavascript("window.lunatikiBack ? lunatikiBack() : false", new ValueCallback<String>() {
      @Override
      public void onReceiveValue(String handled) {
        if (!"true".equals(handled)) moveTaskToBack(true);
      }
    });
  }

  @Override
  protected void onDestroy() {
    web.destroy();
    super.onDestroy();
  }
}
