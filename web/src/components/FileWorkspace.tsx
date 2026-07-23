import {Download, FileJson, FileText} from "lucide-react";
import {api} from "../api";

const derivedFiles = [["source/normalized.md", "规范化原文"], ["planning-bundle.json", "PlanningBundle"], ["project.json", "项目配置"], ["claims.json", "Claims"], ["storyboard.json", "分镜"], ["render-props.json", "渲染参数"], ["shot-list.csv", "镜头表"]] as const;

export const FileWorkspace = ({projectId, source, selectedFile, text, onSelect}: {
  projectId: string;
  source?: {file?: string; format?: string; sha256?: string};
  selectedFile: string;
  text: string;
  onSelect: (file: string) => void;
}) => {
  const pdf = source?.format === "pdf" || source?.file?.toLowerCase().endsWith(".pdf");
  return <div className="file-workspace">
    <section className="source-file-head"><div><FileText size={18}/><div><strong>{source?.file?.split("/").at(-1) ?? "原始文件"}</strong><span>{source?.format?.toUpperCase() ?? "FILE"} · {source?.sha256?.slice(0, 12) ?? "无 Hash"}</span></div></div><a className="secondary-button" href={api.originalSourceUrl(projectId, true)}><Download size={15}/>下载原文件</a></section>
    {pdf ? <object title="原始 PDF" data={api.originalSourceUrl(projectId)} type="application/pdf"><p>浏览器无法预览此 PDF，请使用下载原文件。</p></object> : <div className="source-preview-fallback"><FileText size={24}/><p>此格式使用规范化文本预览，原件可下载。</p></div>}
    <section className="derived-files"><h3>派生文件</h3><div>{derivedFiles.map(([file, label]) => <button className={selectedFile === file ? "selected" : ""} key={file} onClick={() => onSelect(file)}><FileJson size={14}/>{label}</button>)}</div><pre>{text || "选择一个派生文件查看内容"}</pre></section>
  </div>;
};
