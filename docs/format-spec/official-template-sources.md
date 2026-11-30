# Official document examples and correspondence rules

This page separates **official document examples** from the **UDF file format**. An official form example helps establish expected document content and layout for that form type; it does not define the XML/ZIP serialization rules of UDF.

## 1. Giresun Courthouse — UDF and Word examples

The Giresun Courthouse website has a page titled “Uzlaştırma Evrak Örnekleri”, dated 08.09.2020. It explicitly lists downloadable Word and UDF examples for:

- Uzlaşma Teklif Formu;
- Tebligat Talep Dilekçesi;
- Cezaevindeki Tarafa Evrak Gönderme Talep Dilekçesi;
- Ek Süre Talep Dilekçesi;
- other mediation/conciliation documents and reports.

Source: [Giresun Courthouse — Uzlaştırma Evrak Örnekleri](https://giresun.adalet.gov.tr/uzlastirma-evrak-ornekleri-icin-tiklayiniz).

This is an official courthouse website under the `adalet.gov.tr` domain. It is a useful source of real UDF examples. The listing does not state that the downloadable files define a universal UDF schema.

## 2. Ministry of Justice — Uzlaşma Teklif Formu

The Ministry of Justice Alternative Solutions Department hosts the [Uzlaştırma Rehberi](https://alternatifcozumler.adalet.gov.tr/Resimler/SayfaDokuman/20251201151219946Uzla%C5%9Ft%C4%B1rma%20Rehberi.pdf). The guide identifies the Ministry of Justice General Directorate of Criminal Affairs, Alternative Solutions Department as the beneficiary institution and records a first printing in May 2023 and second printing in September 2024.

The guide includes “EK 3: Uzlaşma Teklif Formu Örneği”. It describes the form structure and the information sections, including the offer, the person receiving the offer, the legal explanation, and the response/signature area.

A separate [Uzlaşma Teklif Formu PDF (EK-4)](https://alternatifcozumler.adalet.gov.tr/Resimler/SayfaDokuman/712019111954uzla%C5%9Ft%C4%B1rma%20teklif%20formu.pdf) is also published on the same Ministry subdomain.

These documents are authoritative reference examples for the **conciliation form**. They are not the UDF XML schema. The uploaded UDF sample is structurally useful because it demonstrates a multi-table layout, nested tables, and a footer; its exact layout should be compared against the applicable guide/version before being treated as an implementation profile.

## 3. General official-correspondence regulation

The [Resmî Yazışmalarda Uygulanacak Usul ve Esaslar Hakkında Yönetmelik](https://iidb.adalet.gov.tr/Home/SayfaDetay/resmi-yazismalarda-uygulanacak-usul-ve-esaslar-hakkinda-yonetmelik10062020114243) was published in the Official Gazette on 10 June 2020, issue 31151, as Presidential Decision 2646. The regulation states that it governs official correspondence in electronic and physical environments and applies to public institutions and organizations.

This regulation is a separate source for public-sector correspondence rules. It should not be confused with UDF's technical file format, and its requirements should not be indiscriminately imposed on every UDF document type. Each SDK document profile should record the legal/administrative source and the scope of the form it implements.

## 4. How the project will use these sources

The project will maintain separate layers:

1. **UDF technical profile** — XML structures, package entries, text offsets, style encoding, tables, images, and metadata.
2. **Document templates/profiles** — form-specific sections, labels, fields, and layout, each linked to its authoritative source.
3. **General correspondence guidance** — regulations and guidelines applicable to the target document class.

No legal rule or form requirement will be inferred solely from a sample UDF file.
