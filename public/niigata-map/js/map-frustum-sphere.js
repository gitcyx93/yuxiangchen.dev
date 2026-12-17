// WebGPU clip volume: x/y in [-w,w], z in [0,w]. Shared by map
// and light plans; callers supply the pose and the corresponding Frame VP.
export const MAP_FRUSTUM_SPHERE_WGSL=`
fn mapOutsidePlane(plane:vec4f,p:vec4f,r:f32)->bool {return dot(plane,p)<-r*length(plane.xyz);}
fn mapSphereOutside(vp:mat4x4f,p:vec4f,r:f32)->bool {
  let m=transpose(vp);
  return mapOutsidePlane(m[3]+m[0],p,r)||mapOutsidePlane(m[3]-m[0],p,r)||mapOutsidePlane(m[3]+m[1],p,r)||
    mapOutsidePlane(m[3]-m[1],p,r)||mapOutsidePlane(m[2],p,r)||mapOutsidePlane(m[3]-m[2],p,r);
}
`;
