"use client";

export const dynamic = 'force-dynamic';
import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Award, Search, ArrowRight, CheckCircle, AlertTriangle, Download } from "lucide-react";
import type { Student, SiteSettings } from "@/types";
import { normalizeImageSrc } from "@/lib/image-utils";
import { DegreeCertificate } from "@/components/DegreeCertificate";
import { downloadCertificatePdf } from "@/lib/pdf";

export default function VerifyPage() {
  const searchParams = useSearchParams();
  const initialRoll = searchParams.get("roll") || "";
  const [rollNumber, setRollNumber] = useState(initialRoll);
  const [student, setStudent] = useState<Student | null>(null);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [qrCodeBase64, setQrCodeBase64] = useState("");
  const [hasResults, setHasResults] = useState(false);

  useEffect(() => {
    // Certificate settings are loaded with the verified student record.
    if (initialRoll) handleVerify(initialRoll);
  }, []);

  // SKYLINE_VERIFY_RESULTS_INTEGRATION
  const handleVerify = async (roll: string = rollNumber) => {
    const cleanRoll = roll.trim();
    if (!cleanRoll) return;

    setLoading(true);
    setSearched(true);
    setStudent(null);
    setHasResults(false);
    setQrCodeBase64("");

    try {
      const response = await fetch("/api/student/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roll_number: cleanRoll }),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => null);
      const data = payload?.data;

      if (!response.ok || !data) {
        setStudent(null);
        setHasResults(false);
        return;
      }

      const studentData = data as Student & {
        verification_results?: Student["results_records"];
        verification_has_results?: boolean;
        verification_settings?: {
          institute_name?: string | null;
          site_logo_base64?: string | null;
          office_seal_base64?: string | null;
          hod_signature_base64?: string | null;
          contact_address?: string | null;
          contact_phone_1?: string | null;
          contact_email?: string | null;
        };
      };

      // Use only the actual branding assets returned by the database.
      const savedSettings = studentData.verification_settings;

      if (savedSettings) {
        setSettings({
          ...(savedSettings as unknown as SiteSettings),
          site_logo_base64: normalizeImageSrc(savedSettings.site_logo_base64),
          office_seal_base64: normalizeImageSrc(savedSettings.office_seal_base64),
          hod_signature_base64: normalizeImageSrc(savedSettings.hod_signature_base64)
        } as SiteSettings);
      }


      const resultRecords = Array.isArray(studentData.verification_results)
        ? studentData.verification_results
        : [];

      const verifiedHasResults =
        studentData.verification_has_results === true;

      const fullStudent: Student = {
        ...studentData,
        photo_base64: normalizeImageSrc(studentData.photo_base64),
        results_records: resultRecords,
        attendance_records: [],
        fee_ledgers: []
      };

      setStudent(fullStudent);
      setHasResults(verifiedHasResults);

      if (verifiedHasResults) {
        const verificationUrl =
          `${window.location.origin}/verify?roll=${encodeURIComponent(studentData.roll_number)}`;

        const qrUrl =
          `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(verificationUrl)}`;

        const qrResponse = await fetch(qrUrl);

        if (qrResponse.ok) {
          const blob = await qrResponse.blob();
          const reader = new FileReader();

          reader.onloadend = () => {
            setQrCodeBase64(reader.result as string);
          };

          reader.readAsDataURL(blob);
        }
      }
    } catch (error) {
      console.error("[VERIFY_PAGE] Verification failed:", error);
      setStudent(null);
      setHasResults(false);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-cream/20 py-24 px-4 sm:px-6 lg:px-8 flex flex-col items-center">
      <div className="max-w-4xl w-full space-y-12">
        <div className="text-center space-y-4">
          <Award className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="text-4xl font-extrabold font-heading text-slate-900">Credential Verification Portal</h1>
          <p className="text-gray-500 text-sm max-w-xl mx-auto">Verify Skyline Institute professional diplomas and certifications.</p>
        </div>

        <div className="bg-white rounded-3xl border p-6 md:p-8 shadow-xl max-w-2xl mx-auto space-y-5">
          <div className="space-y-2 text-left">
            <label className="text-xs font-bold font-mono uppercase text-slate-500">Enter Roll Number</label>
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="e.g. STL-2026-001"
                  value={rollNumber}
                  onChange={e => setRollNumber(e.target.value)}
                  className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-semibold text-slate-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                />
              </div>
              <button onClick={() => handleVerify()} disabled={loading} className="px-6 py-3 bg-primary hover:bg-primary/95 text-white text-sm font-bold rounded-2xl transition-all shadow-md flex items-center justify-center gap-2">
                {loading ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <><span>Verify</span><ArrowRight className="w-4 h-4" /></>}
              </button>
            </div>
          </div>
        </div>

        {searched && !loading && (
          <div className="space-y-8">
            {student ? (
              <>
                {hasResults ? (
                  <>
                    <div className="bg-emerald-50 border border-emerald-150 rounded-2xl p-5 flex flex-col sm:flex-row items-center gap-4 max-w-2xl mx-auto">
                      <CheckCircle className="w-8 h-8 text-emerald-600" />
                      <div className="text-left text-xs text-emerald-800">
                        We confirm that <strong>{student.name}</strong> has completed the program and holds a verified certificate.
                      </div>
                    </div>
                    <DegreeCertificate student={student} settings={settings} qrCodeBase64={qrCodeBase64} />
                    <div className="flex justify-center">
                      <button onClick={() => downloadCertificatePdf(student, settings, qrCodeBase64)} className="flex items-center gap-2 px-6 py-3 bg-emerald-600 text-white text-xs font-bold rounded-xl shadow-md">
                        <Download className="w-4 h-4" /> Download Verified PDF
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="bg-amber-50 border border-amber-150 rounded-2xl p-5 flex flex-col sm:flex-row items-center gap-4 max-w-2xl mx-auto">
                    <AlertTriangle className="w-8 h-8 text-amber-600" />
                    <div className="text-left text-xs text-amber-800">
                      <strong>{student.name}</strong> is enrolled in <strong>{student.course_name}</strong> but has not yet been awarded a certificate. No results are on record.
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="bg-rose-50 border border-rose-150 rounded-3xl p-8 max-w-xl mx-auto text-center space-y-4">
                <AlertTriangle className="w-10 h-10 text-rose-600 mx-auto" />
                <h3 className="text-lg font-bold text-rose-950">Verification Unsuccessful</h3>
                <p className="text-xs text-rose-700">The roll number "{rollNumber}" was not found in our database.</p>
                <button onClick={() => { setSearched(false); setRollNumber(""); }} className="text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 px-4 py-2 rounded-xl">Try Another Search</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}