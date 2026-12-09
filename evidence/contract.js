export const sites = {
  EAST: '东岸中心', NORTH: '北区工坊', WEST: '西城服务站', SOUTH: '南区分部',
};

export const metrics = {
  reuse: { title:'包装回收率', part:'实际回收批次', total:'交付包装批次', unit:'批次', theme:'责任' },
  resolved: { title:'按期答复率', part:'期内答复工单', total:'到期待答工单', unit:'工单', theme:'沟通' },
  inspected: { title:'验收一次通过率', part:'首次验收通过项', total:'送交验收项', unit:'验收项', theme:'品质' },
};

export const people = {
  LIN: { title:'林可 · 数据联络', work:'source' },
  YAN: { title:'严真 · 文案编辑', work:'editor' },
  ZHOU: { title:'周平 · 事实审校', work:'reviewer' },
  LU: { title:'陆青 · 对外发布', work:'release' },
};

export class FactError extends Error {
  constructor(code,message,status=422,detail) {
    super(message);
    this.code=code;
    this.status=status;
    this.detail=detail;
  }
}

export function verify(condition,code,message,status,detail) {
  if (!condition) throw new FactError(code,message,status,detail);
}

export function key(value,name) {
  verify(typeof value==='string' && /^[A-Z0-9][A-Z0-9_-]{0,47}$/.test(value),
    'key',name+'须为大写编号');
  return value;
}

export function integer(value,name,low=0,high=1_000_000) {
  verify(Number.isSafeInteger(value) && value>=low && value<=high,'integer',name+'超出范围');
  return value;
}

export function content(value,name,length=240) {
  verify(typeof value==='string' && value.trim().length>0 && value.trim().length<=length,
    'text',name+'不能为空或超出 '+length+' 字');
  return value.trim();
}

export function month(value) {
  verify(typeof value==='string' && /^20\d\d-(?:0[1-9]|1[0-2])$/.test(value),'month','月份须使用 YYYY-MM');
  return value;
}

export function itemOf(object,id,name) {
  verify(typeof id==='string' && Object.hasOwn(object,id),'reference',name+'不存在',404);
  return object[id];
}

export function scopeIds(input) {
  verify(Array.isArray(input) && input.length>0 && input.length<=Object.keys(sites).length,
    'scope','至少选择一个网点');
  const unique=new Set(input);
  verify(unique.size===input.length,'scope-repeat','同一个网点不能重复');
  return [...unique].map(id=>{ itemOf(sites,id,'网点'); return id; }).sort();
}

export function person(id,work) {
  const actor=people[id];
  verify(actor?.work===work,'desk-role','此岗位无权办理该操作',403);
  return actor;
}
