package com.papyrus.quizclash.galaxy;

import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.*;
import com.facebook.react.uimanager.ViewManager;
import com.samsung.android.sdk.iap.lib.constants.HelperDefine;
import com.samsung.android.sdk.iap.lib.helper.IapHelper;
import java.util.*;

public final class GalaxyPackage implements ReactPackage {
    private final String mode;
    public GalaxyPackage(String mode) { this.mode = mode; }
    @Override public List<ViewManager> createViewManagers(ReactApplicationContext ctx) {
        return Collections.emptyList();
    }
    @Override public List<NativeModule> createNativeModules(ReactApplicationContext ctx) {
        return Collections.singletonList(new Billing(ctx, mode));
    }

    public static final class Billing extends ReactContextBaseJavaModule {
        private static final String SKU = "papyrus_tokens_100";
        private final String mode;
        Billing(ReactApplicationContext ctx, String mode) { super(ctx); this.mode = mode; }
        @Override public String getName() { return "PapyrusGalaxy"; }
        @Override public Map<String,Object> getConstants() { return Collections.singletonMap("mode",mode); }
        private interface Request { boolean start(IapHelper helper); }
        private void run(Promise p, Request request) {
            UiThreadUtil.runOnUiThread(() -> {
                try {
                    if ("registration".equals(mode) || getReactApplicationContext().getCurrentActivity() == null) {
                        p.reject("UNAVAILABLE","Galaxy Store is not available"); return;
                    }
                    IapHelper helper = IapHelper.getInstance(getReactApplicationContext().getApplicationContext());
                    helper.setOperationMode("production".equals(mode)
                        ? HelperDefine.OperationMode.OPERATION_MODE_PRODUCTION
                        : HelperDefine.OperationMode.OPERATION_MODE_TEST);
                    if (!request.start(helper)) p.reject("BUSY","Samsung IAP is busy");
                } catch (RuntimeException e) { p.reject("IAP","Samsung IAP unavailable"); }
            });
        }
        @ReactMethod public void price(Promise p) {
            run(p, helper -> {
                helper.getProductsDetails(SKU, (error, products) -> {
                    if (error != null && error.getErrorCode() == 0 && products != null) {
                        for (var product : products) if (SKU.equals(product.getItemId())) {
                            p.resolve(product.getItemPriceString()); return;
                        }
                    }
                    p.reject("PRODUCT","Product unavailable");
                });
                return true;
            });
        }
        @ReactMethod public void owned(Promise p) {
            run(p, helper -> helper.getOwnedList(HelperDefine.PRODUCT_TYPE_ITEM, (error, items) -> {
                if (error == null || error.getErrorCode() != 0) { p.reject("OWNED","Could not load purchases"); return; }
                WritableArray result = Arguments.createArray();
                if (items != null) for (var item : items) if (SKU.equals(item.getItemId())) {
                    WritableMap entry = Arguments.createMap();
                    entry.putString("account", item.getObfuscatedAccountId());
                    entry.putString("purchaseId", item.getPurchaseId());
                    result.pushMap(entry);
                }
                p.resolve(result);
            }));
        }
        @ReactMethod public void buy(String account, Promise p) {
            run(p, helper -> helper.startPayment(SKU, account, null, (error, item) -> {
                if (error == null || error.getErrorCode() != 0 || item == null || !SKU.equals(item.getItemId())) {
                    p.reject("PURCHASE","No purchase completed"); return;
                }
                p.resolve(item.getPurchaseId());
            }));
        }
        @ReactMethod public void consume(String id, Promise p) {
            run(p, helper -> helper.consumePurchasedItems(id, (error, results) -> {
                if (error != null && error.getErrorCode() == 0 && results != null) {
                    for (var item : results) if (id.equals(item.getPurchaseId()) && item.getStatusCode() == 0) {
                        p.resolve(true); return;
                    }
                }
                p.reject("CONSUME","Delivery pending");
            }));
        }
    }
}
