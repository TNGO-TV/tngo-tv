"use client";

import React, { useState } from "react";
import Link from "next/link";
import type { StorefrontProduct } from "../store-catalogue";
import { StorefrontCmsEditor } from "./storefront-cms-editor";
import { MerchandiseApp } from "./merchandise-app";
import { FflImporterPanel } from "./ffl-importer-panel";
import "./shop-cms.css";

export function ShopCmsShell({ products }: { products: StorefrontProduct[] }) {
  const [workspace, setWorkspace] = useState<"storefront" | "products" | "dealers">("storefront");

  return (
    <div className="scms-root">
      <header className="scms-topbar">
        <div className="scms-topbarInner">
          <div className="scms-brand">
            <span className="scms-pill">SHOP.TNGO.TV / CMS</span>
            <h1 className="text-base font-extrabold tracking-tight text-white sm:text-lg">
              TNGO Store Control Room
            </h1>
          </div>

          <div className="scms-tabs" role="tablist" aria-label="Store CMS workspaces">
            <button
              type="button"
              role="tab"
              aria-selected={workspace === "storefront"}
              data-active={workspace === "storefront" ? "true" : "false"}
              onClick={() => setWorkspace("storefront")}
              className="scms-tab"
            >
              Storefront Design &amp; Upsells
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={workspace === "products"}
              data-active={workspace === "products" ? "true" : "false"}
              onClick={() => setWorkspace("products")}
              className="scms-tab"
            >
              Products, Inventory &amp; CSV ({products.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={workspace === "dealers"}
              data-active={workspace === "dealers" ? "true" : "false"}
              onClick={() => setWorkspace("dealers")}
              className="scms-tab"
            >
              FFL Dealer Directory
            </button>
            <Link href="/shop" className="scms-tab inline-flex items-center">
              View Live Store ↗
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="scms-main">
        {workspace === "storefront" ? (
          <StorefrontCmsEditor products={products} />
        ) : workspace === "products" ? (
          <MerchandiseApp />
        ) : (
          <FflImporterPanel />
        )}
      </main>
    </div>
  );
}
